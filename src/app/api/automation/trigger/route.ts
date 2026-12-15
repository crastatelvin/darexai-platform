import { NextResponse } from "next/server";
import { withAuth } from "@/lib/protected-route";
import { db } from "@/lib/db";
import { qualifyLead } from "@/lib/ai";
import { getResolvedSettings, isWhatsAppConfigured } from "@/lib/settings";
import { sendWhatsAppMessage } from "@/lib/whatsapp";
import { automationTriggerSchema, parseBody } from "@/lib/validation";
import { rateLimit, clientIp, RATE_LIMITS } from "@/lib/rate-limit";
import { logger } from "@/lib/logger";

export const POST = withAuth(async (req, ctx) => {
  const { tenantId, userId } = ctx;
  const rl = rateLimit(`automation:${clientIp(req)}:${userId}`, RATE_LIMITS.automation.limit, RATE_LIMITS.automation.windowMs);
  if (!rl.success) {
    return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });
  }

  const parsed = parseBody(automationTriggerSchema, await req.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.issues }, { status: 400 });
  }
  const { name, email, phone, notes } = parsed.data;
  const executionLogs: string[] = [];
  executionLogs.push(`[1/5] Initiating automation flow for lead: ${name} (${email})`);

  // 1. Upsert contact (unique per tenant+email)
  let contact = await db.contact.findFirst({ where: { email, tenantId } });
  if (!contact) {
    contact = await db.contact.create({
      data: { name, email, phone: phone || null, status: "LEAD", tenantId },
    });
    executionLogs.push(`Created new lead contact. ID: ${contact.id}`);
  } else {
    executionLogs.push(`Found existing lead contact. ID: ${contact.id}`);
  }

  // 2. AI qualification
  executionLogs.push("[2/5] Running AI Lead Qualification Analysis...");
  const { score: qualificationScore, reasoning, source } = await qualifyLead(
    { name, email, notes },
    tenantId,
  );
  executionLogs.push(
    `[${source === "ai" ? "Groq AI" : source === "mock" ? "Mock AI" : "Fallback AI"}] Assigned qualification score: ${qualificationScore}`,
  );
  executionLogs.push(`Decision Point: Qualification Score is ${qualificationScore}. Threshold is 80.`);

  let autoWhatsAppSent = false;
  let autoTaskCreated = false;

  // 3. Score > 80 actions
  if (qualificationScore > 80) {
    executionLogs.push("[3/5] Score > 80: Triggering automated outreach and follow-up creation.");
    const messageBody = `Hi ${name}! Thanks for reaching out. Your inquiry has been pre-qualified for our Accelerated Pilot Program. Let's schedule a kickoff call this week!`;

    const settings = await getResolvedSettings(tenantId);
    let sendStatus = "Skipped (no phone on file)";
    if (contact.phone) {
      const result = await sendWhatsAppMessage(contact.phone, messageBody, {
        accessToken: settings.whatsappAccessToken,
        phoneNumberId: settings.whatsappPhoneNumberId,
        configured: isWhatsAppConfigured(settings),
      });
      sendStatus = result.status;
      autoWhatsAppSent = result.success;
    }
    await db.timelineEvent.create({
      data: {
        tenantId,
        contactId: contact.id,
        type: "whatsapp",
        direction: "outbound",
        title: "Automated Lead Qualification Outreach (WhatsApp)",
        body: messageBody,
        sentiment: "positive",
        intent: "sales",
        metadata: { sendStatus },
      },
    });
    executionLogs.push(`WhatsApp outreach logged (${sendStatus}).`);

    const taskTitle = `Follow up with high-value lead: ${name}`;
    await db.task.create({
      data: {
        title: taskTitle,
        description: `Lead score: ${qualificationScore}%\nReasoning: ${reasoning}\n\nAutomated WhatsApp sent. Contact them to lock in a discovery call date.`,
        status: "PENDING",
        dueDate: new Date(Date.now() + 24 * 60 * 60 * 1000),
        contactId: contact.id,
        tenantId,
        userId,
      },
    });
    autoTaskCreated = true;
    executionLogs.push(`Created CRM follow-up task: "${taskTitle}" (due tomorrow).`);
  } else {
    executionLogs.push("[3/5] Score <= 80: Skipped automated outreach and task creation. Lead marked for manual review.");
  }

  // 4. Audit
  executionLogs.push("[4/5] Recording audit trail entry.");
  await db.auditLog.create({
    data: {
      action: "LEAD_QUALIFICATION_FLOW",
      details: `Lead: ${name} (${email}). Score: ${qualificationScore}/100. Actions: [WhatsApp: ${autoWhatsAppSent ? "SENT" : "SKIPPED"}, Task: ${autoTaskCreated ? "CREATED" : "SKIPPED"}]. Reasoning: ${reasoning}`,
      tenantId,
      userId,
    },
  });
  logger.info({ tenantId, score: qualificationScore, source }, "Lead qualification complete");
  executionLogs.push("[5/5] Lead Qualification Workflow completed successfully.");

  return NextResponse.json({
    success: true,
    score: qualificationScore,
    reasoning,
    source,
    autoWhatsAppSent,
    autoTaskCreated,
    executionLogs,
  });
});
