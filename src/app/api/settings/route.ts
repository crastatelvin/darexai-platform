import { NextResponse } from "next/server";
import { withAuth } from "@/lib/protected-route";
import { db } from "@/lib/db";
import { encryptSecret } from "@/lib/crypto";
import { settingsUpdateSchema, parseBody } from "@/lib/validation";
import { getResolvedSettings } from "@/lib/settings";
import { logger } from "@/lib/logger";

/** Workspace integration settings. Secrets are write-only from the client's view. */
export const GET = withAuth(
  async (_req, ctx) => {
    const [resolved, row] = await Promise.all([
      getResolvedSettings(ctx.tenantId),
      db.tenantSetting.findUnique({ where: { organizationId: ctx.tenantId } }),
    ]);
    return NextResponse.json({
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
      whatsappAccessTokenEnc?: string | null;
      whatsappPhoneNumberId?: string | null;
      whatsappAutoReply?: boolean;
    } = {};
    if (d.groqApiKey) data.groqApiKeyEnc = encryptSecret(d.groqApiKey);
    if (d.clearGroqApiKey) data.groqApiKeyEnc = null;
    if (d.groqModel !== undefined) data.groqModel = d.groqModel;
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

    return NextResponse.json({
      groqApiKeyConfigured: !!row.groqApiKeyEnc,
      whatsappAccessTokenConfigured: !!row.whatsappAccessTokenEnc,
      whatsappPhoneNumberId: row.whatsappPhoneNumberId,
      whatsappAutoReply: row.whatsappAutoReply,
    });
  },
  { minRole: "admin" },
);
