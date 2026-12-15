import { NextResponse } from "next/server";
import { withAuth } from "@/lib/protected-route";
import { db } from "@/lib/db";
import { encryptSecret } from "@/lib/crypto";
import { settingsUpdateSchema, parseBody } from "@/lib/validation";
import { getResolvedSettings } from "@/lib/settings";
import { aiProviderCatalog, getTenantAIConfig } from "@/lib/ai-providers";
import { logger } from "@/lib/logger";

/** Workspace integration settings. Secrets are write-only from the client's view. */
export const GET = withAuth(
  async (_req, ctx) => {
    const [resolved, row, aiConfig] = await Promise.all([
      getResolvedSettings(ctx.tenantId),
      db.tenantSetting.findUnique({ where: { organizationId: ctx.tenantId } }),
      getTenantAIConfig(ctx.tenantId),
    ]);
    return NextResponse.json({
      ai: {
        provider: aiConfig.provider,
        model: aiConfig.model,
        fastModel: aiConfig.fastModel,
        baseUrl: aiConfig.baseUrl,
        configured: aiConfig.configured,
        apiKeyFromWorkspace: !!row?.aiApiKeyEnc,
        providers: aiProviderCatalog(),
      },
      groqApiKeyConfigured: !!resolved.groqApiKey,
      groqApiKeyFromWorkspace: !!row?.groqApiKeyEnc,
      groqModel: resolved.groqModel,
      whatsappAccessTokenConfigured: !!resolved.whatsappAccessToken,
      whatsappAccessTokenFromWorkspace: !!row?.whatsappAccessTokenEnc,
      whatsappPhoneNumberId: resolved.whatsappPhoneNumberId,
      whatsappAutoReply: resolved.whatsappAutoReply,
    });
  },
  { minRole: "admin" },
);

export const PUT = withAuth(
  async (req, ctx) => {
    const body = await req.json().catch(() => ({}));
    const parsed = parseBody(settingsUpdateSchema, body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.issues }, { status: 400 });
    }
    const d = parsed.data;

    const data: {
      groqApiKeyEnc?: string | null;
      groqModel?: string;
      aiProvider?: string;
      aiApiKeyEnc?: string | null;
      aiModel?: string | null;
      aiFastModel?: string | null;
      aiBaseUrl?: string | null;
      whatsappAccessTokenEnc?: string | null;
      whatsappPhoneNumberId?: string | null;
      whatsappAutoReply?: boolean;
    } = {};
    if (d.groqApiKey) {
      const enc = encryptSecret(d.groqApiKey);
      data.groqApiKeyEnc = enc;
      data.aiApiKeyEnc = enc;
      data.aiProvider = "groq";
    }
    if (d.clearGroqApiKey) {
      data.groqApiKeyEnc = null;
      data.aiApiKeyEnc = null;
    }
    if (d.groqModel !== undefined) {
      data.groqModel = d.groqModel;
      data.aiModel = d.groqModel;
    }

    // Unified multi-provider AI fields
    if (d.aiProvider !== undefined) data.aiProvider = d.aiProvider;
    if (d.aiApiKey) data.aiApiKeyEnc = encryptSecret(d.aiApiKey);
    if (d.clearAiApiKey) data.aiApiKeyEnc = null;
    if (d.aiModel !== undefined) data.aiModel = d.aiModel || null;
    if (d.aiFastModel !== undefined) data.aiFastModel = d.aiFastModel || null;
    if (d.aiBaseUrl !== undefined) data.aiBaseUrl = d.aiBaseUrl || null;
    if (d.whatsappAccessToken)
      data.whatsappAccessTokenEnc = encryptSecret(d.whatsappAccessToken);
    if (d.clearWhatsappAccessToken) data.whatsappAccessTokenEnc = null;
    if (d.whatsappPhoneNumberId !== undefined)
      data.whatsappPhoneNumberId = d.whatsappPhoneNumberId || null;
    if (d.whatsappAutoReply !== undefined)
      data.whatsappAutoReply = d.whatsappAutoReply;

    const row = await db.tenantSetting.upsert({
      where: { organizationId: ctx.tenantId },
      create: { organizationId: ctx.tenantId, ...data },
      update: data,
    });

    // Keep webhook tenant routing in sync with the configured number.
    if (d.whatsappPhoneNumberId) {
      await db.whatsAppChannel.upsert({
        where: { phoneNumberId: d.whatsappPhoneNumberId },
        create: {
          organizationId: ctx.tenantId,
          phoneNumberId: d.whatsappPhoneNumberId,
        },
        update: { organizationId: ctx.tenantId },
      });
    }

    await db.auditLog.create({
      data: {
        action: "UPDATE_SETTINGS",
        details: "Updated workspace integration settings",
        tenantId: ctx.tenantId,
        userId: ctx.userId,
      },
    });
    logger.info({ tenantId: ctx.tenantId }, "Workspace settings updated");

    const aiConfig = await getTenantAIConfig(ctx.tenantId);
    return NextResponse.json({
      ai: {
        provider: aiConfig.provider,
        model: aiConfig.model,
        fastModel: aiConfig.fastModel,
        baseUrl: aiConfig.baseUrl,
        configured: aiConfig.configured,
      },
      groqApiKeyConfigured: !!row.groqApiKeyEnc || aiConfig.provider === "groq" && aiConfig.configured,
      whatsappAccessTokenConfigured: !!row.whatsappAccessTokenEnc,
      whatsappPhoneNumberId: row.whatsappPhoneNumberId,
      whatsappAutoReply: row.whatsappAutoReply,
    });
  },
  { minRole: "admin" },
);
