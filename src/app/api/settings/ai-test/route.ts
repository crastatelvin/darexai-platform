import { NextResponse } from "next/server";
import { withAuth } from "@/lib/protected-route";
import { getTenantAIConfig, resolveAIConfig, testAIConfig } from "@/lib/ai-providers";
import { aiTestSchema, parseBody } from "@/lib/validation";
import { rateLimit, clientIp, RATE_LIMITS } from "@/lib/rate-limit";

/**
 * "Test connection" for the workspace AI provider.
 * Accepts unsaved form values (provider/key/model/baseUrl) to probe before
 * saving; omitted fields fall back to the saved workspace config, then env.
 * The API key is never echoed back.
 */
export const POST = withAuth(
  async (req, ctx) => {
    const rl = rateLimit(
      `ai-test:${clientIp(req)}:${ctx.userId}`,
      RATE_LIMITS.automation.limit,
      RATE_LIMITS.automation.windowMs,
    );
    if (!rl.success) {
      return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });
    }

    const parsed = parseBody(aiTestSchema, await req.json().catch(() => ({})));
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.issues }, { status: 400 });
    }
    const b = parsed.data;

    const saved = await getTenantAIConfig(ctx.tenantId);
    const config = resolveAIConfig({
      provider: b.aiProvider || saved.provider,
      apiKey: b.aiApiKey || saved.apiKey,
      model: b.aiModel || saved.model,
      fastModel: b.aiFastModel || saved.fastModel,
      baseUrl: b.aiBaseUrl || saved.baseUrl,
    });

    if (!config.configured) {
      return NextResponse.json(
        {
          ok: false,
          provider: config.provider,
          model: config.model,
          error: config.missing || "Provider is not configured",
        },
        { status: 200 },
      );
    }

    const result = await testAIConfig(config);
    return NextResponse.json(result, { status: 200 });
  },
  { minRole: "admin" },
);
