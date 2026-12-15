import { NextResponse } from "next/server";
import { withAuth } from "@/lib/protected-route";
import { db } from "@/lib/db";
import { sendWhatsAppMessage } from "@/lib/whatsapp";
import { getResolvedSettings, isWhatsAppConfigured } from "@/lib/settings";
import { whatsappSendSchema, parseBody } from "@/lib/validation";
import { rateLimit, clientIp, RATE_LIMITS } from "@/lib/rate-limit";

export const POST = withAuth(async (req, ctx) => {
  const { tenantId, userId } = ctx;
  const rl = rateLimit(`wa-send:${clientIp(req)}:${userId}`, RATE_LIMITS.whatsappSend.limit, RATE_LIMITS.whatsappSend.windowMs);
  if (!rl.success) {
    return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });
  }

  const parsed = parseBody(whatsappSendSchema, await req.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.issues }, { status: 400 });
  }
  const { contactId, messageText } = parsed.data;

  const contact = await db.contact.findFirst({
    where: { id: contactId, tenantId },
  });
  if (!contact || !contact.phone) {
    return NextResponse.json(
      { error: "Contact not found or missing phone number" },
      { status: 404 },
    );
  }

  const settings = await getResolvedSettings(tenantId);
  const configured = isWhatsAppConfigured(settings);
  const sendResult = await sendWhatsAppMessage(contact.phone, messageText, {
    accessToken: settings.whatsappAccessToken,
    phoneNumberId: settings.whatsappPhoneNumberId,
    configured,
  });
  if (!sendResult.success) {
    return NextResponse.json({ error: sendResult.status }, { status: 502 });
  }

  const event = await db.timelineEvent.create({
    data: {
      tenantId,
      contactId: contact.id,
      type: "whatsapp",
      direction: "outbound",
      title: "Manual Business Response (WhatsApp)",
      body: messageText,
      sentiment: "neutral",
      intent: "general",
      metadata: { messageId: sendResult.messageId ?? null, simulated: !configured },
    },
  });
  await db.auditLog.create({
    data: {
      action: "SEND_WHATSAPP_MANUAL",
      details: `Sent WhatsApp to ${contact.name} (${sendResult.status})`,
      tenantId,
      userId,
    },
  });
  return NextResponse.json(event, { status: 201 });
});
