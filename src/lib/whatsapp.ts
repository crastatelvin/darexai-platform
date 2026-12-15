import crypto from "node:crypto";
import { whatsappGraphVersion } from "./env";
import { logger } from "./logger";
import { safeEqual } from "./crypto";

/**
 * WhatsApp helpers: outbound send (Meta Cloud API) + webhook security.
 * Graph API version is env-configurable (was hardcoded to v17.0, EOL).
 */

export interface WhatsAppConfig {
  accessToken: string | null;
  phoneNumberId: string | null;
  configured: boolean;
}

export function isPlaceholder(v: string | null | undefined): boolean {
  return !v || v.startsWith("your-");
}

/**
 * Verify Meta's X-Hub-Signature-256 header against the raw request body.
 * Uses HMAC-SHA256 with the app secret; constant-time comparison.
 */
export function verifyWebhookSignature(
  rawBody: string,
  signatureHeader: string | null,
  appSecret: string,
): boolean {
  if (!signatureHeader?.startsWith("sha256=")) return false;
  const expected =
    "sha256=" +
    crypto.createHmac("sha256", appSecret).update(rawBody, "utf8").digest("hex");
  return safeEqual(expected, signatureHeader);
}

export async function sendWhatsAppMessage(
  toPhone: string,
  text: string,
  config: WhatsAppConfig,
): Promise<{ success: boolean; status: string; messageId?: string }> {
  const cleanPhone = toPhone.replace(/\D/g, "");

  if (!config.configured) {
    // Simulation mode: log only. Production deployments must configure
    // real Meta credentials; callers check `configured` before dispatch.
    logger.info(
      { to: cleanPhone, bodyLength: text.length },
      "[WhatsApp simulation outbound]",
    );
    return {
      success: true,
      status: "Sent (Mocked Simulation Mode)",
      messageId: `mock-msg-${crypto.randomBytes(4).toString("hex")}`,
    };
  }

  const url = `https://graph.facebook.com/${whatsappGraphVersion()}/${config.phoneNumberId}/messages`;
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: cleanPhone,
        type: "text",
        text: { preview_url: false, body: text },
      }),
    });
    if (!response.ok) {
      const errorText = await response.text();
      logger.error({ status: response.status, body: errorText.slice(0, 500) }, "Meta WhatsApp send failed");
      return { success: false, status: "Failed Meta API request" };
    }
    const data = (await response.json()) as {
      messages?: Array<{ id?: string }>;
    };
    return {
      success: true,
      status: "Sent (Meta Cloud API)",
      messageId: data.messages?.[0]?.id,
    };
  } catch (error) {
    logger.error({ err: error }, "Meta WhatsApp request threw");
    return {
      success: false,
      status: error instanceof Error ? error.message : "API request error",
    };
  }
}
