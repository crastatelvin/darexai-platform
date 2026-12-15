import { describe, it, expect } from "vitest";
import {
  AI_PROVIDERS,
  AI_PROVIDER_IDS,
  aiProviderCatalog,
  resolveAIConfig,
  toAnthropicPayload,
  toGeminiContents,
  toOpenAIStyleMessages,
  type InternalMessage,
} from "../src/lib/ai-providers";

describe("provider registry", () => {
  it("covers all major provider kinds with unique ids", () => {
    expect(AI_PROVIDER_IDS).toEqual(
      expect.arrayContaining([
        "groq", "openai", "anthropic", "google", "azure",
        "openrouter", "deepseek", "mistral", "xai", "ollama", "custom",
      ]),
    );
    expect(Object.keys(AI_PROVIDERS).sort()).toEqual([...AI_PROVIDER_IDS].sort());
    const kinds = new Set(Object.values(AI_PROVIDERS).map((p) => p.kind));
    expect(kinds).toEqual(new Set(["groq", "anthropic", "google", "azure", "openai-compatible"]));
  });

  it("catalog exposes metadata without secrets", () => {
    const catalog = aiProviderCatalog({ GROQ_API_KEY: "gsk_test" });
    const groq = catalog.find((c) => c.id === "groq");
    expect(groq?.envConfigured).toBe(true);
    expect(groq?.defaultModel).toBe("openai/gpt-oss-120b");
    expect(JSON.stringify(catalog)).not.toContain("gsk_test");
  });
});

describe("resolveAIConfig precedence", () => {
  it("defaults to groq with env key", () => {
    const c = resolveAIConfig(null, { GROQ_API_KEY: "gsk_x" });
    expect(c.provider).toBe("groq");
    expect(c.configured).toBe(true);
    expect(c.model).toBe("openai/gpt-oss-120b");
    expect(c.fastModel).toBe("openai/gpt-oss-20b");
  });

  it("treats placeholder keys as unconfigured", () => {
    const c = resolveAIConfig(null, { GROQ_API_KEY: "your-groq-api-key" });
    expect(c.configured).toBe(false);
    expect(c.missing).toContain("Groq");
  });

  it("tenant settings beat env", () => {
    const c = resolveAIConfig(
      { provider: "openai", apiKey: "sk-tenant", model: "gpt-custom", fastModel: "gpt-fast" },
      { OPENAI_API_KEY: "sk-env", OPENAI_MODEL: "gpt-env" },
    );
    expect(c.provider).toBe("openai");
    expect(c.apiKey).toBe("sk-tenant");
    expect(c.model).toBe("gpt-custom");
    expect(c.fastModel).toBe("gpt-fast");
  });

  it("env beats built-in defaults per provider", () => {
    const c = resolveAIConfig(null, {
      AI_PROVIDER: "anthropic",
      ANTHROPIC_API_KEY: "sk-ant-x",
      ANTHROPIC_MODEL: "claude-custom",
    });
    expect(c.provider).toBe("anthropic");
    expect(c.model).toBe("claude-custom");
    expect(c.configured).toBe(true);
  });

  it("azure requires endpoint + deployment(model) + key", () => {
    expect(resolveAIConfig(null, { AI_PROVIDER: "azure", AZURE_OPENAI_API_KEY: "k" }).configured).toBe(false);
    const ok = resolveAIConfig(
      { provider: "azure", apiKey: "k", model: "my-deployment", baseUrl: "https://res.openai.azure.com" },
      {},
    );
    expect(ok.configured).toBe(true);
    expect(ok.model).toBe("my-deployment");
  });

  it("ollama is configured without a key", () => {
    const c = resolveAIConfig({ provider: "ollama" }, {});
    expect(c.configured).toBe(true);
    expect(c.baseUrl).toContain("11434");
  });

  it("custom requires base URL and model", () => {
    expect(resolveAIConfig({ provider: "custom" }, {}).configured).toBe(false);
    const ok = resolveAIConfig(
      { provider: "custom", baseUrl: "http://localhost:1234/v1", model: "local-model" },
      {},
    );
    expect(ok.configured).toBe(true);
  });

  it("unknown provider ids fall back to groq", () => {
    const c = resolveAIConfig({ provider: "bogus" }, { GROQ_API_KEY: "gsk_x" });
    expect(c.provider).toBe("groq");
  });

  it("google accepts GEMINI_API_KEY alias", () => {
    const c = resolveAIConfig(null, { AI_PROVIDER: "google", GEMINI_API_KEY: "AIza_x" });
    expect(c.provider).toBe("google");
    expect(c.configured).toBe(true);
  });
});

describe("message converters", () => {
  const conversation: InternalMessage[] = [
    { role: "system", content: "You are helpful." },
    { role: "user", content: "Search Bob" },
    {
      role: "assistant",
      content: "",
      toolCalls: [{ id: "call_1", name: "search_contacts", args: { query: "Bob" } }],
    },
    { role: "tool", toolCallId: "call_1", toolName: "search_contacts", content: '{"count":1}' },
    { role: "assistant", content: "Found Bob." },
  ];

  it("openai-style: tool_calls + tool role", () => {
    const out = toOpenAIStyleMessages(conversation);
    const assistant = out[2] as { tool_calls?: Array<{ function: { name: string } }> };
    expect(assistant.tool_calls?.[0].function.name).toBe("search_contacts");
    expect(out[3]).toMatchObject({ role: "tool", tool_call_id: "call_1" });
  });

  it("anthropic: system extracted, tool_use/tool_result blocks", () => {
    const { system, messages } = toAnthropicPayload(conversation);
    expect(system).toBe("You are helpful.");
    const assistant = messages[1];
    expect(assistant.content).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: "tool_use", id: "call_1", name: "search_contacts" }),
      ]),
    );
    const toolMsg = messages[2];
    expect(toolMsg.content).toEqual([
      expect.objectContaining({ type: "tool_result", tool_use_id: "call_1" }),
    ]);
  });

  it("gemini: model role, functionCall/functionResponse parts", () => {
    const { system, contents } = toGeminiContents(conversation);
    expect(system).toBe("You are helpful.");
    const modelMsg = contents.find((c) => c.role === "model");
    expect(JSON.stringify(modelMsg)).toContain("functionCall");
    expect(JSON.stringify(contents)).toContain("functionResponse");
    expect(JSON.stringify(contents)).toContain("search_contacts");
  });
});
