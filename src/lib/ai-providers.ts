import Groq from "groq-sdk";
import OpenAI, { AzureOpenAI } from "openai";
import Anthropic from "@anthropic-ai/sdk";
import { GoogleGenAI } from "@google/genai";
import { db } from "./db";
import { decryptSecret } from "./crypto";
import { logger } from "./logger";

/**
 * Unified multi-provider AI layer.
 *
 * Providers by kind:
 *  - native SDKs: Groq, Anthropic (Claude), Google (Gemini)
 *  - OpenAI-compatible HTTP: OpenAI, Azure OpenAI, OpenRouter, DeepSeek,
 *    Mistral, xAI, Ollama (local), and `custom` (any compatible endpoint —
 *    LiteLLM, vLLM, LM Studio, Together, Fireworks, … via base URL)
 *
 * Configuration precedence: per-workspace Settings (encrypted key) →
 * platform env vars for that provider → built-in defaults below.
 * Models are env-overridable per provider because providers deprecate
 * models on a schedule (e.g. Groq shut down llama-3.3-70b-versatile
 * on 2026-08-16 in favour of openai/gpt-oss-120b).
 */

export const AI_PROVIDER_IDS = [
  "groq",
  "openai",
  "anthropic",
  "google",
  "azure",
  "openrouter",
  "deepseek",
  "mistral",
  "xai",
  "ollama",
  "custom",
] as const;

export type AIProviderId = (typeof AI_PROVIDER_IDS)[number];
export type ProviderKind = "groq" | "anthropic" | "google" | "azure" | "openai-compatible";

export interface ProviderDef {
  id: AIProviderId;
  label: string;
  kind: ProviderKind;
  envKey: string;
  envKeyAliases?: string[];
  envModel?: string;
  envFastModel?: string;
  envBaseUrl?: string;
  defaultBaseUrl?: string;
  defaultModel: string;
  defaultFastModel?: string;
  requiresKey: boolean;
  requiresBaseUrl?: boolean;
  keyPlaceholder: string;
  hint: string;
}

export const AI_PROVIDERS: Record<AIProviderId, ProviderDef> = {
  groq: {
    id: "groq", label: "Groq", kind: "groq",
    envKey: "GROQ_API_KEY", envModel: "GROQ_MODEL", envFastModel: "GROQ_FAST_MODEL",
    defaultModel: "openai/gpt-oss-120b", defaultFastModel: "openai/gpt-oss-20b",
    requiresKey: true, keyPlaceholder: "gsk_…",
    hint: "Fast inference. llama-3.3-70b-versatile was shut down Aug 2026.",
  },
  openai: {
    id: "openai", label: "OpenAI", kind: "openai-compatible",
    envKey: "OPENAI_API_KEY", envModel: "OPENAI_MODEL", envFastModel: "OPENAI_FAST_MODEL", envBaseUrl: "OPENAI_BASE_URL",
    defaultModel: "gpt-4o-mini", defaultFastModel: "gpt-4o-mini",
    requiresKey: true, keyPlaceholder: "sk-…",
    hint: "GPT-4o / GPT-5 family via the official API.",
  },
  anthropic: {
    id: "anthropic", label: "Anthropic (Claude)", kind: "anthropic",
    envKey: "ANTHROPIC_API_KEY", envModel: "ANTHROPIC_MODEL", envFastModel: "ANTHROPIC_FAST_MODEL",
    defaultModel: "claude-sonnet-4-5", defaultFastModel: "claude-haiku-4-5",
    requiresKey: true, keyPlaceholder: "sk-ant-…",
    hint: "Claude Sonnet for reasoning/tools, Haiku for classification.",
  },
  google: {
    id: "google", label: "Google (Gemini)", kind: "google",
    envKey: "GOOGLE_AI_API_KEY", envKeyAliases: ["GEMINI_API_KEY"],
    envModel: "GOOGLE_MODEL", envFastModel: "GOOGLE_FAST_MODEL",
    defaultModel: "gemini-2.5-flash", defaultFastModel: "gemini-2.5-flash-lite",
    requiresKey: true, keyPlaceholder: "AIza…",
    hint: "Gemini API. GOOGLE_AI_API_KEY or GEMINI_API_KEY both work.",
  },
  azure: {
    id: "azure", label: "Azure OpenAI", kind: "azure",
    envKey: "AZURE_OPENAI_API_KEY", envModel: "AZURE_OPENAI_DEPLOYMENT", envBaseUrl: "AZURE_OPENAI_ENDPOINT",
    defaultModel: "", requiresKey: true, requiresBaseUrl: true,
    keyPlaceholder: "Azure key",
    hint: "Requires endpoint (https://resource.openai.azure.com) and a deployment name as the model.",
  },
  openrouter: {
    id: "openrouter", label: "OpenRouter", kind: "openai-compatible",
    envKey: "OPENROUTER_API_KEY", envModel: "OPENROUTER_MODEL", envFastModel: "OPENROUTER_FAST_MODEL",
    envBaseUrl: "OPENROUTER_BASE_URL", defaultBaseUrl: "https://openrouter.ai/api/v1",
    defaultModel: "openai/gpt-4o-mini", defaultFastModel: "openai/gpt-4o-mini",
    requiresKey: true, keyPlaceholder: "sk-or-…",
    hint: "One key, hundreds of models (provider/model slugs).",
  },
  deepseek: {
    id: "deepseek", label: "DeepSeek", kind: "openai-compatible",
    envKey: "DEEPSEEK_API_KEY", envModel: "DEEPSEEK_MODEL", envFastModel: "DEEPSEEK_FAST_MODEL",
    envBaseUrl: "DEEPSEEK_BASE_URL", defaultBaseUrl: "https://api.deepseek.com",
    defaultModel: "deepseek-chat", defaultFastModel: "deepseek-chat",
    requiresKey: true, keyPlaceholder: "sk-…",
    hint: "deepseek-chat (tool-capable).",
  },
  mistral: {
    id: "mistral", label: "Mistral AI", kind: "openai-compatible",
    envKey: "MISTRAL_API_KEY", envModel: "MISTRAL_MODEL", envFastModel: "MISTRAL_FAST_MODEL",
    envBaseUrl: "MISTRAL_BASE_URL", defaultBaseUrl: "https://api.mistral.ai/v1",
    defaultModel: "mistral-large-latest", defaultFastModel: "mistral-small-latest",
    requiresKey: true, keyPlaceholder: "Mistral key",
    hint: "mistral-large for tools/reasoning, mistral-small for classification.",
  },
  xai: {
    id: "xai", label: "xAI (Grok)", kind: "openai-compatible",
    envKey: "XAI_API_KEY", envModel: "XAI_MODEL", envFastModel: "XAI_FAST_MODEL",
    envBaseUrl: "XAI_BASE_URL", defaultBaseUrl: "https://api.x.ai/v1",
    defaultModel: "grok-4", requiresKey: true, keyPlaceholder: "xai-…",
    hint: "Grok models via api.x.ai (OpenAI-compatible).",
  },
  ollama: {
    id: "ollama", label: "Ollama (local)", kind: "openai-compatible",
    envKey: "OLLAMA_API_KEY", envModel: "OLLAMA_MODEL", envFastModel: "OLLAMA_FAST_MODEL",
    envBaseUrl: "OLLAMA_BASE_URL", defaultBaseUrl: "http://localhost:11434/v1",
    defaultModel: "llama3.1", requiresKey: false,
    keyPlaceholder: "(no key needed)",
    hint: "Self-hosted models. On Fly.io point the base URL at your reachable Ollama endpoint — localhost is the container itself.",
  },
  custom: {
    id: "custom", label: "Custom (OpenAI-compatible)", kind: "openai-compatible",
    envKey: "AI_API_KEY", envModel: "AI_MODEL", envFastModel: "AI_FAST_MODEL", envBaseUrl: "AI_BASE_URL",
    defaultModel: "", requiresKey: false, requiresBaseUrl: true,
    keyPlaceholder: "Optional key",
    hint: "Any OpenAI-compatible endpoint: LiteLLM, vLLM, LM Studio, Together, Fireworks, Perplexity… Set base URL + model.",
  },
};

export function isAIProviderId(v: string): v is AIProviderId {
  return (AI_PROVIDER_IDS as readonly string[]).includes(v);
}

// ---------------------------------------------------------------------------
// Internal (provider-neutral) message/tool types
// ---------------------------------------------------------------------------

export interface InternalToolDef {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface InternalToolCall {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

export type InternalMessage =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string; toolCalls?: InternalToolCall[] }
  | { role: "tool"; toolCallId: string; toolName?: string; content: string };

export interface ChatResult {
  text: string;
  toolCalls: InternalToolCall[];
  provider: AIProviderId;
  model: string;
}

export interface ChatRequest {
  messages: InternalMessage[];
  tools?: InternalToolDef[];
  temperature?: number;
  jsonMode?: boolean;
  maxTokens?: number;
}

// ---------------------------------------------------------------------------
// Configuration resolution
// ---------------------------------------------------------------------------

export interface ResolvedAIConfig {
  provider: AIProviderId;
  def: ProviderDef;
  apiKey: string | null;
  baseUrl: string | null;
  model: string;
  fastModel: string;
  configured: boolean;
  /** Why not configured (for friendly errors/UI), when applicable. */
  missing?: string;
}

export interface TenantAIInput {
  provider?: string | null;
  apiKey?: string | null; // already decrypted
  model?: string | null;
  fastModel?: string | null;
  baseUrl?: string | null;
}

function isPlaceholderKey(v: string | null | undefined): boolean {
  return !v || v.startsWith("your-") || v === "your-groq-api-key";
}

/** Pure resolution (unit-testable): tenant plaintext settings > env > defaults. */
export function resolveAIConfig(
  tenant: TenantAIInput | null | undefined,
  env: Record<string, string | undefined> = process.env,
): ResolvedAIConfig {
  const providerRaw = tenant?.provider || env.AI_PROVIDER || "groq";
  const provider: AIProviderId = isAIProviderId(providerRaw) ? providerRaw : "groq";
  const def = AI_PROVIDERS[provider];

  const envKey =
    env[def.envKey] ||
    def.envKeyAliases?.map((a) => env[a]).find(Boolean) ||
    undefined;
  const apiKey = tenant?.apiKey || (isPlaceholderKey(envKey) ? null : envKey) || null;

  const model =
    tenant?.model || (def.envModel ? env[def.envModel] : undefined) || def.defaultModel;
  const fastModel =
    tenant?.fastModel ||
    (def.envFastModel ? env[def.envFastModel] : undefined) ||
    def.defaultFastModel ||
    model;

  const baseUrl =
    tenant?.baseUrl ||
    (def.envBaseUrl ? env[def.envBaseUrl] : undefined) ||
    def.defaultBaseUrl ||
    null;

  let configured = true;
  let missing: string | undefined;
  if (def.requiresKey && isPlaceholderKey(apiKey)) {
    configured = false;
    missing = `${def.label} API key is not set`;
  } else if (def.requiresBaseUrl && !baseUrl) {
    configured = false;
    missing = `${def.label} base URL / endpoint is not set`;
  } else if (!model) {
    configured = false;
    missing = `${def.label} model/deployment is not set`;
  }

  return { provider, def, apiKey, baseUrl, model, fastModel, configured, missing };
}

/** DB-backed resolution for a workspace (decrypts stored key). */
export async function getTenantAIConfig(
  tenantId?: string | null,
): Promise<ResolvedAIConfig> {
  if (!tenantId) return resolveAIConfig(null);
  const row = await db.tenantSetting.findUnique({
    where: { organizationId: tenantId },
  });
  if (!row) return resolveAIConfig(null);

  const aiKey = row.aiApiKeyEnc ? decryptSecret(row.aiApiKeyEnc) : null;
  const legacyGroqKey = row.groqApiKeyEnc ? decryptSecret(row.groqApiKeyEnc) : null;
  // Explicit provider always wins (including keyless providers like ollama/
  // custom). Legacy groqApiKeyEnc only supplies the key for provider=groq rows
  // created before the unified ai* fields existed.
  const provider =
    row.aiProvider && isAIProviderId(row.aiProvider) ? row.aiProvider : "groq";

  return resolveAIConfig({
    provider,
    apiKey: aiKey || (provider === "groq" ? legacyGroqKey : null),
    model: provider === "groq" ? row.aiModel || row.groqModel : row.aiModel,
    fastModel: row.aiFastModel,
    baseUrl: row.aiBaseUrl,
  });
}

/** Public metadata for Settings UI (never includes secrets). */
export function aiProviderCatalog(env: Record<string, string | undefined> = process.env) {
  return AI_PROVIDER_IDS.map((id) => {
    const def = AI_PROVIDERS[id];
    const envKey =
      env[def.envKey] || def.envKeyAliases?.map((a) => env[a]).find(Boolean);
    return {
      id,
      label: def.label,
      kind: def.kind,
      requiresKey: def.requiresKey,
      requiresBaseUrl: !!def.requiresBaseUrl,
      defaultModel: def.defaultModel,
      defaultFastModel: def.defaultFastModel || def.defaultModel,
      defaultBaseUrl: def.defaultBaseUrl || null,
      envConfigured: def.requiresKey ? !isPlaceholderKey(envKey) : true,
      envKeyName: def.envKey,
      keyPlaceholder: def.keyPlaceholder,
      hint: def.hint,
    };
  });
}

// ---------------------------------------------------------------------------
// Converters (exported for unit tests)
// ---------------------------------------------------------------------------

type AnyRecord = Record<string, unknown>;

export function toOpenAIStyleMessages(messages: InternalMessage[]): AnyRecord[] {
  return messages.map((m) => {
    if (m.role === "tool") {
      return { role: "tool", tool_call_id: m.toolCallId, content: m.content };
    }
    if (m.role === "assistant") {
      return {
        role: "assistant",
        content: m.content || null,
        ...(m.toolCalls?.length
          ? {
              tool_calls: m.toolCalls.map((tc) => ({
                id: tc.id,
                type: "function",
                function: { name: tc.name, arguments: JSON.stringify(tc.args) },
              })),
            }
          : {}),
      };
    }
    return { role: m.role, content: m.content };
  });
}

export function toAnthropicPayload(messages: InternalMessage[]) {
  const system = messages
    .filter((m) => m.role === "system")
    .map((m) => (m as { content: string }).content)
    .join("\n");
  const converted: Array<{ role: "user" | "assistant"; content: unknown[] }> = [];
  for (const m of messages) {
    if (m.role === "system") continue;
    if (m.role === "tool") {
      converted.push({
        role: "user",
        content: [
          { type: "tool_result", tool_use_id: m.toolCallId, content: m.content },
        ],
      });
    } else if (m.role === "assistant") {
      const blocks: unknown[] = [];
      if (m.content) blocks.push({ type: "text", text: m.content });
      for (const tc of m.toolCalls ?? []) {
        blocks.push({ type: "tool_use", id: tc.id, name: tc.name, input: tc.args });
      }
      converted.push({ role: "assistant", content: blocks.length ? blocks : [{ type: "text", text: "" }] });
    } else {
      converted.push({ role: "user", content: [{ type: "text", text: m.content }] });
    }
  }
  return { system, messages: converted };
}

export function toGeminiContents(messages: InternalMessage[]) {
  const system = messages
    .filter((m) => m.role === "system")
    .map((m) => (m as { content: string }).content)
    .join("\n");
  const contents: Array<{ role: string; parts: unknown[] }> = [];
  for (const m of messages) {
    if (m.role === "system") continue;
    if (m.role === "tool") {
      let response: unknown;
      try {
        response = JSON.parse(m.content);
      } catch {
        response = { content: m.content };
      }
      contents.push({
        role: "user",
        parts: [
          {
            functionResponse: {
              name: m.toolName || "tool",
              response: typeof response === "object" && response !== null ? response : { content: response },
            },
          },
        ],
      });
    } else if (m.role === "assistant") {
      const parts: unknown[] = [];
      if (m.content) parts.push({ text: m.content });
      for (const tc of m.toolCalls ?? []) {
        parts.push({ functionCall: { name: tc.name, args: tc.args } });
      }
      contents.push({ role: "model", parts: parts.length ? parts : [{ text: "" }] });
    } else {
      contents.push({ role: "user", parts: [{ text: m.content }] });
    }
  }
  return { system, contents };
}

// ---------------------------------------------------------------------------
// Adapters
// ---------------------------------------------------------------------------

function parseJsonArgs(raw: string | undefined): Record<string, unknown> {
  if (!raw) return {};
  try {
    const v = JSON.parse(raw) as unknown;
    return typeof v === "object" && v !== null ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

const JSON_MODE_PROVIDERS = new Set<AIProviderId>(["openai", "groq", "deepseek", "mistral", "xai", "openrouter"]);

async function openAICompatibleChat(config: ResolvedAIConfig, req: ChatRequest): Promise<ChatResult> {
  const client =
    config.provider === "azure"
      ? new AzureOpenAI({
          apiKey: config.apiKey || undefined,
          endpoint: config.baseUrl || undefined,
          apiVersion: process.env.AZURE_OPENAI_API_VERSION || "2024-10-21",
          deployment: config.model,
          timeout: 60_000,
          maxRetries: 1,
        })
      : new OpenAI({
          apiKey: config.apiKey || "not-needed",
          baseURL: config.baseUrl || undefined,
          timeout: 60_000,
          maxRetries: 1,
        });

  const completion = await client.chat.completions.create({
    model: config.model,
    messages: toOpenAIStyleMessages(req.messages) as never,
    ...(req.tools?.length
      ? {
          tools: req.tools.map((t) => ({
            type: "function" as const,
            function: { name: t.name, description: t.description, parameters: t.parameters },
          })),
          tool_choice: "auto" as const,
        }
      : {}),
    ...(req.temperature !== undefined ? { temperature: req.temperature } : {}),
    ...(req.jsonMode && JSON_MODE_PROVIDERS.has(config.provider)
      ? { response_format: { type: "json_object" as const } }
      : {}),
  });

  const msg = completion.choices[0]?.message;
  return {
    text: msg?.content || "",
    toolCalls: (msg?.tool_calls ?? [])
      .filter((tc) => tc.type === "function")
      .map((tc) => ({
        id: tc.id,
        name: tc.function.name,
        args: parseJsonArgs(tc.function.arguments),
      })),
    provider: config.provider,
    model: config.model,
  };
}

async function groqChat(config: ResolvedAIConfig, req: ChatRequest): Promise<ChatResult> {
  const groq = new Groq({ apiKey: config.apiKey as string, timeout: 60_000, maxRetries: 1 });
  const completion = await groq.chat.completions.create({
    model: config.model,
    messages: toOpenAIStyleMessages(req.messages) as never,
    ...(req.tools?.length
      ? {
          tools: req.tools.map((t) => ({
            type: "function" as const,
            function: { name: t.name, description: t.description, parameters: t.parameters },
          })),
          tool_choice: "auto" as const,
        }
      : {}),
    ...(req.temperature !== undefined ? { temperature: req.temperature } : {}),
    ...(req.jsonMode ? { response_format: { type: "json_object" as const } } : {}),
  });
  const msg = completion.choices[0]?.message;
  return {
    text: msg?.content || "",
    toolCalls: (msg?.tool_calls ?? [])
      .filter((tc) => tc.type === "function")
      .map((tc) => ({
        id: tc.id,
        name: tc.function.name,
        args: parseJsonArgs(tc.function.arguments),
      })),
    provider: config.provider,
    model: config.model,
  };
}

async function anthropicChat(config: ResolvedAIConfig, req: ChatRequest): Promise<ChatResult> {
  const client = new Anthropic({ apiKey: config.apiKey as string, timeout: 60_000, maxRetries: 1 });
  const { system, messages } = toAnthropicPayload(req.messages);
  const response = await client.messages.create({
    model: config.model,
    max_tokens: req.maxTokens || 4096,
    ...(system ? { system } : {}),
    messages: messages as never,
    ...(req.tools?.length
      ? {
          tools: req.tools.map((t) => ({
            name: t.name,
            description: t.description,
            input_schema: t.parameters as { type: "object"; properties?: Record<string, unknown> },
          })),
        }
      : {}),
    ...(req.temperature !== undefined ? { temperature: req.temperature } : {}),
  });

  let text = "";
  const toolCalls: InternalToolCall[] = [];
  for (const block of response.content) {
    if (block.type === "text") text += block.text;
    else if (block.type === "tool_use") {
      toolCalls.push({
        id: block.id,
        name: block.name,
        args: (block.input ?? {}) as Record<string, unknown>,
      });
    }
  }
  return { text, toolCalls, provider: config.provider, model: config.model };
}

async function googleChat(config: ResolvedAIConfig, req: ChatRequest): Promise<ChatResult> {
  const ai = new GoogleGenAI({ apiKey: config.apiKey as string });
  const { system, contents } = toGeminiContents(req.messages);
  const response = await ai.models.generateContent({
    model: config.model,
    contents: contents as never,
    config: {
      ...(system ? { systemInstruction: system } : {}),
      ...(req.temperature !== undefined ? { temperature: req.temperature } : {}),
      ...(req.jsonMode ? { responseMimeType: "application/json" } : {}),
      ...(req.maxTokens ? { maxOutputTokens: req.maxTokens } : {}),
      ...(req.tools?.length
        ? {
            tools: [
              {
                functionDeclarations: req.tools.map((t) => ({
                  name: t.name,
                  description: t.description,
                  parameters: t.parameters,
                })),
              },
            ],
          }
        : {}),
    },
  });
  return {
    text: response.text || "",
    toolCalls: (response.functionCalls ?? []).map((fc, i) => ({
      id: fc.id || `gemini-call-${i}`,
      name: fc.name || "unknown",
      args: (fc.args ?? {}) as Record<string, unknown>,
    })),
    provider: config.provider,
    model: config.model,
  };
}

/** Single entry point for a (non-tool-loop) chat completion. */
export async function chatCompletion(
  config: ResolvedAIConfig,
  req: ChatRequest,
): Promise<ChatResult> {
  if (!config.configured) {
    throw new Error(config.missing || `${config.def.label} is not configured`);
  }
  switch (config.def.kind) {
    case "groq":
      return groqChat(config, req);
    case "anthropic":
      return anthropicChat(config, req);
    case "google":
      return googleChat(config, req);
    default:
      return openAICompatibleChat(config, req);
  }
}

/**
 * Tool-calling loop: model → execute tools → feed results back (bounded).
 * `executeTool` is supplied by the caller (agent route) so DB/audit logic
 * stays in one place; `onToolCall` emits streaming UI events.
 */
export async function chatWithTools(opts: {
  config: ResolvedAIConfig;
  systemPrompt: string;
  history: InternalMessage[];
  currentMessage: string;
  tools: InternalToolDef[];
  executeTool: (name: string, args: Record<string, unknown>) => Promise<Record<string, unknown>>;
  onToolCall?: (call: InternalToolCall) => void;
  maxRounds?: number;
}): Promise<string> {
  const payload: InternalMessage[] = [
    { role: "system", content: opts.systemPrompt },
    ...opts.history.slice(0, -1),
    { role: "user", content: opts.currentMessage },
  ];

  for (let round = 0; round < (opts.maxRounds ?? 4); round++) {
    const result = await chatCompletion(opts.config, {
      messages: payload,
      tools: opts.tools,
      temperature: 0.2,
    });
    if (!result.toolCalls.length) return result.text;
    payload.push({
      role: "assistant",
      content: result.text,
      toolCalls: result.toolCalls,
    });
    for (const call of result.toolCalls) {
      opts.onToolCall?.(call);
      const toolResult = await opts.executeTool(call.name, call.args);
      payload.push({
        role: "tool",
        toolCallId: call.id,
        toolName: call.name,
        content: JSON.stringify(toolResult),
      });
    }
  }
  return "I executed the requested actions, but the conversation needs another step — please ask me to continue.";
}

/** Lightweight connectivity probe used by Settings → "Test connection". */
export async function testAIConfig(
  config: ResolvedAIConfig,
): Promise<
  | { ok: true; provider: AIProviderId; model: string; latencyMs: number; replySample: string }
  | { ok: false; provider: AIProviderId; model: string; error: string }
> {
  const started = Date.now();
  try {
    const result = await chatCompletion(config, {
      messages: [{ role: "user", content: "Reply with exactly the word: pong" }],
      temperature: 0,
      maxTokens: 32,
    });
    return {
      ok: true,
      provider: config.provider,
      model: config.model,
      latencyMs: Date.now() - started,
      replySample: result.text.slice(0, 80),
    };
  } catch (err) {
    logger.warn({ err, provider: config.provider }, "AI provider test failed");
    return {
      ok: false,
      provider: config.provider,
      model: config.model,
      error: err instanceof Error ? err.message.slice(0, 300) : "Unknown error",
    };
  }
}
