import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { sendWhatsAppMessage, verifyWebhookSignature } from "@/lib/whatsapp";
import { classifyMessage } from "@/lib/ai";
import { chatCompletion, getTenantAIConfig } from "@/lib/ai-providers";
import { getResolvedSettings, isWhatsAppConfigured } from "@/lib/settings";
import { logger } from "@/lib/logger";
import crypto from "node:crypto";

/**
 * WhatsApp webhook (Meta Cloud API).
 * Security/correctness properties:
 *  - GET verification against WHATSAPP_VERIFY_TOKEN (platform env)
 *  - POST signature verification via X-Hub-Signature-256 (required in prod)
 *  - Tenant routing by metadata.phone_number_id -> WhatsAppChannel.
 *    Unknown numbers are dropped (logged), NEVER assigned to a random tenant.
 *  - Idempotency: every Meta message/status id is recorded in WebhookEvent;
 *    replays are acknowledged without duplicate side effects.
 *  - Simulation payloads are accepted only outside production.
 */

const isProd = process.env.NODE_ENV === "production";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const mode = searchParams.get("hub.mode");
  const token = searchParams.get("hub.verify_token");
  const challenge = searchParams.get("hub.challenge");
  const verifyToken = process.env.WHATSAPP_VERIFY_TOKEN;

  if (!verifyToken) {
    logger.error("WHATSAPP_VERIFY_TOKEN not configured — webhook verification unavailable");
    return NextResponse.json({ error: "Server misconfigured" }, { status: 500 });
  }
  if (mode === "subscribe" && token === verifyToken && challenge) {
    return new Response(challenge, { status: 200 });
  }
  return NextResponse.json({ error: "Forbidden" }, { status: 403 });
}

interface InboundMessage {
  externalId: string;
  from: string;
  senderName: string;
  text: string;
  phoneNumberId: string | null;
  isSimulation: boolean;
  tenantIdHint?: string;
}

export async function POST(request: NextRequest) {
  const rawBody = await request.text();

  let body: Record<string, unknown>;
  try {
    body = JSON.parse(rawBody || "{}") as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  // Dev simulation tool: a logged-in dashboard session may inject a simulated
  // webhook without a Meta signature (the UI cannot know the app secret).
  // Real Meta payloads always require a valid signature in production.
  let simulationTenantId: string | undefined;
  const isSimulationPayload = body.simulation === true;
  if (isSimulationPayload && !isProd) {
    const { getTenantContext } = await import("@/lib/session");
    const ctx = await getTenantContext();
    if (ctx) simulationTenantId = ctx.tenantId;
  }

  // --- Signature verification (fail closed in production) ---
  const appSecret = process.env.WHATSAPP_APP_SECRET;
  const signature = request.headers.get("x-hub-signature-256");
  if (appSecret && !simulationTenantId) {
    if (!verifyWebhookSignature(rawBody, signature, appSecret)) {
      logger.warn("WhatsApp webhook signature verification FAILED");
      return NextResponse.json({ error: "Invalid signature" }, { status: 403 });
    }
  } else if (isProd) {
    logger.error("WHATSAPP_APP_SECRET unset in production — rejecting webhook");
    return NextResponse.json({ error: "Server misconfigured" }, { status: 500 });
  }

  try {
    const messages = extractMessages(body, simulationTenantId);

    // Status-only events: record for idempotency/audit, no side effects.
    for (const s of extractStatuses(body)) {
      await recordWebhookEvent("whatsapp", `${s.id}:${s.status}`).catch(() => undefined);
    }

    if (messages.length === 0) {
      return new Response("EVENT_RECEIVED", { status: 200 });
    }

    let lastReply: { autoReplied: boolean; reply: string } = {
      autoReplied: false,
      reply: "",
    };

    for (const msg of messages) {
      lastReply = await processInbound(msg);
    }

    const isSim = messages[0]?.isSimulation;
    return new Response(
      isSim ? JSON.stringify({ success: true, ...lastReply }) : "EVENT_RECEIVED",
      {
        status: 200,
        headers: isSim ? { "Content-Type": "application/json" } : {},
      },
    );
  } catch (error) {
    logger.error({ err: error }, "WhatsApp webhook processing failed");
    // Return 200 to stop Meta retry storms on poison payloads; the error is logged.
    // (Retry-worthy transient DB failures are handled by Meta's natural redelivery
    // window for genuinely unreachable endpoints, not error responses.)
    return new Response("EVENT_RECEIVED", { status: 200 });
  }
}

// ---------------------------------------------------------------------------

async function processInbound(msg: InboundMessage) {
  const cleanFrom = msg.from.replace(/\D/g, "");
  if (!cleanFrom || !msg.text) {
    return { autoReplied: false, reply: "" };
  }

  // --- Tenant resolution ---
  let tenantId = "";

  if (msg.phoneNumberId) {
    const channel = await db.whatsAppChannel.findUnique({
      where: { phoneNumberId: msg.phoneNumberId },
    });
    if (!channel) {
      logger.error(
        { phoneNumberId: msg.phoneNumberId },
        "WhatsApp webhook for unmapped phone_number_id — drop (configure channel in Settings)",
      );
      return { autoReplied: false, reply: "" };
    }
    tenantId = channel.organizationId;
  } else if (msg.tenantIdHint) {
    // Authenticated dashboard simulation: route to the caller's workspace.
    tenantId = msg.tenantIdHint;
  } else if (!isProd) {
    // Dev/simulation convenience only: first workspace. Never in production.
    const first = await db.organization.findFirst({ orderBy: { createdAt: "asc" } });
    if (!first) {
      logger.warn("Simulation webhook with no workspace in DB — drop");
      return { autoReplied: false, reply: "" };
    }
    tenantId = first.id;
  } else {
    logger.error("Production webhook without phone_number_id routing — drop");
    return { autoReplied: false, reply: "" };
  }

  // --- Idempotency (skip Meta replays) ---
  const fresh = await recordWebhookEvent("whatsapp", msg.externalId);
  if (!fresh) {
    logger.info({ externalId: msg.externalId }, "Duplicate webhook delivery ignored");
    return { autoReplied: false, reply: "" };
  }

  // --- Contact resolution (tenant-scoped) ---
  let contact = await db.contact.findFirst({
    where: { tenantId, phone: { contains: cleanFrom } },
  });
  if (!contact) {
    try {
      contact = await db.contact.create({
        data: {
          name: msg.senderName || "WhatsApp Client",
          phone: `+${cleanFrom}`,
          status: "LEAD",
          tenantId,
        },
      });
    } catch {
      contact = await db.contact.findFirst({
        where: { tenantId, phone: { contains: cleanFrom } },
      });
      if (!contact) throw new Error("Contact creation race unresolved");
    }
  }

  // --- AI classification (fast model, keyword fallback) ---
  const { sentiment, intent, summary } = await classifyMessage(msg.text, tenantId);

  await db.timelineEvent.create({
    data: {
      tenantId,
      contactId: contact.id,
      type: "whatsapp",
      direction: "inbound",
      title: `WhatsApp inbound from ${msg.senderName || "customer"}`,
      body: msg.text,
      sentiment,
      intent,
      metadata: { externalId: msg.externalId, summary },
    },
  });

  // --- Optional auto-reply ---
  const settings = await getResolvedSettings(tenantId);
  let autoReplyText = "";
  if (settings.whatsappAutoReply) {
    autoReplyText = await generateAutoReply(msg, settings, tenantId);
    if (autoReplyText) {
      const configured = isWhatsAppConfigured(settings);
      const sendResult = await sendWhatsAppMessage(cleanFrom, autoReplyText, {
        accessToken: settings.whatsappAccessToken,
        phoneNumberId: settings.whatsappPhoneNumberId,
        configured,
      });
      if (sendResult.success) {
        await db.timelineEvent.create({
          data: {
            tenantId,
            contactId: contact.id,
            type: "whatsapp",
            direction: "outbound",
            title: "Automated AI Response (WhatsApp)",
            body: autoReplyText,
            sentiment: "neutral",
            intent: "general",
            metadata: { messageId: sendResult.messageId ?? null, simulated: !configured },
          },
        });
      }
    }
  }

  return { autoReplied: settings.whatsappAutoReply && !!autoReplyText, reply: autoReplyText };
}

async function generateAutoReply(
  msg: InboundMessage,
  _settings: Awaited<ReturnType<typeof getResolvedSettings>>,
  tenantId: string,
): Promise<string> {
  const config = await getTenantAIConfig(tenantId);
  if (!config.configured) {
    return `Hi ${msg.senderName}, thanks for messaging us! We received your WhatsApp and a representative will contact you shortly.`;
  }
  try {
    const fastConfig = { ...config, model: config.fastModel };
    const result = await chatCompletion(fastConfig, {
      messages: [
        {
          role: "user",
          content: `You are the automated assistant for this business. Reply to this WhatsApp message from ${msg.senderName}: "${msg.text}". Professional, polite, under 150 characters.`,
        },
      ],
      temperature: 0.3,
      maxTokens: 256,
    });
    return result.text.slice(0, 1024);
  } catch (err) {
    logger.warn({ err, provider: config.provider }, "Auto-reply generation failed");
    return `Hi ${msg.senderName}, thanks for your message — a representative will follow up shortly.`;
  }
}

async function recordWebhookEvent(provider: string, externalId: string): Promise<boolean> {
  try {
    await db.webhookEvent.create({
      data: { provider, externalId, payload: {} },
    });
    return true;
  } catch {
    return false; // unique-violation => already processed
  }
}

// ---------------------------------------------------------------------------
// Payload parsing (Meta shape + dev simulation shape)
// ---------------------------------------------------------------------------

interface MetaEntry {
  entry?: Array<{
    changes?: Array<{
      value?: {
        metadata?: { phone_number_id?: string };
        contacts?: Array<{ profile?: { name?: string } }>;
        messages?: Array<{
          id?: string;
          from?: string;
          text?: { body?: string };
          type?: string;
        }>;
        statuses?: Array<{ id?: string; status?: string }>;
      };
    }>;
  }>;
}

function extractMessages(
  body: Record<string, unknown>,
  simulationTenantId?: string,
): InboundMessage[] {
  if (body.simulation) {
    if (isProd) {
      logger.warn("Simulation webhook rejected in production");
      return [];
    }
    const b = body as unknown as { from?: string; name?: string; text?: string };
    return [
      {
        externalId: `sim-${crypto.randomUUID()}`,
        from: b.from || "1555019921",
        senderName: b.name || "Mock WhatsApp Client",
        text: b.text || "Hello, I want to buy your enterprise software license.",
        phoneNumberId: null,
        isSimulation: true,
        tenantIdHint: simulationTenantId,
      },
    ];
  }

  const meta = body as unknown as MetaEntry;
  const out: InboundMessage[] = [];
  for (const entry of meta.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const value = change.value;
      if (!value?.messages) continue;
      const phoneNumberId = value.metadata?.phone_number_id ?? null;
      const contactName = value.contacts?.[0]?.profile?.name || "WhatsApp Client";
      for (const m of value.messages) {
        if (m.type && m.type !== "text") continue; // text-only for now (media = backlog)
        out.push({
          externalId: m.id || `noid-${crypto.randomUUID()}`,
          from: m.from || "",
          senderName: contactName,
          text: m.text?.body || "",
          phoneNumberId,
          isSimulation: false,
        });
      }
    }
  }
  return out;
}

function extractStatuses(body: Record<string, unknown>) {
  const meta = body as unknown as MetaEntry;
  const out: Array<{ id: string; status: string }> = [];
  for (const entry of meta.entry ?? []) {
    for (const change of entry.changes ?? []) {
      for (const s of change.value?.statuses ?? []) {
        if (s.id && s.status) out.push({ id: s.id, status: s.status });
      }
    }
  }
  return out;
}
