import { db } from "./db";
import { decryptSecret } from "./crypto";
import { groqFastModel, groqModel } from "./env";

export interface ResolvedSettings {
  groqApiKey: string | null;
  groqModel: string;
  groqFastModel: string;
  whatsappAccessToken: string | null;
  whatsappPhoneNumberId: string | null;
  whatsappVerifyToken: string | null;
  whatsappAutoReply: boolean;
}

/**
 * Per-tenant settings (DB, encrypted secrets) fall back to platform env.
 * DB values win — tenants can bring their own Groq/WhatsApp keys.
 */
export async function getResolvedSettings(
  tenantId?: string | null,
): Promise<ResolvedSettings> {
  const row = tenantId
    ? await db.tenantSetting.findUnique({
        where: { organizationId: tenantId },
      })
    : null;

  const dec = (v: string | null | undefined) =>
    v ? decryptSecret(v) : null;

  return {
    groqApiKey: dec(row?.groqApiKeyEnc) || process.env.GROQ_API_KEY || null,
    groqModel: row?.groqModel || groqModel(),
    groqFastModel: groqFastModel(),
    whatsappAccessToken:
      dec(row?.whatsappAccessTokenEnc) ||
      process.env.WHATSAPP_ACCESS_TOKEN ||
      null,
    whatsappPhoneNumberId:
      row?.whatsappPhoneNumberId ||
      process.env.WHATSAPP_PHONE_NUMBER_ID ||
      null,
    whatsappVerifyToken:
      dec(row?.whatsappVerifyTokenEnc) ||
      process.env.WHATSAPP_VERIFY_TOKEN ||
      null,
    whatsappAutoReply:
      row?.whatsappAutoReply ??
      process.env.WHATSAPP_AUTO_REPLY !== "false",
  };
}

export function isAiConfigured(s: ResolvedSettings): boolean {
  return !!s.groqApiKey && s.groqApiKey !== "your-groq-api-key";
}

export function isWhatsAppConfigured(s: ResolvedSettings): boolean {
  return (
    !!s.whatsappAccessToken &&
    s.whatsappAccessToken !== "your-meta-access-token" &&
    !!s.whatsappPhoneNumberId &&
    s.whatsappPhoneNumberId !== "your-meta-phone-number-id"
  );
}
