import { NextRequest, NextResponse } from "next/server";
import { withAuth, type TenantContext } from "@/lib/protected-route";
import { db } from "@/lib/db";
import { nextBestAction } from "@/lib/crm-logic";
import { getGroqForTenant } from "@/lib/ai";
import { getResolvedSettings, isWhatsAppConfigured } from "@/lib/settings";
import { sendWhatsAppMessage } from "@/lib/whatsapp";
import { agentChatSchema, parseBody } from "@/lib/validation";
import { rateLimit, clientIp, RATE_LIMITS } from "@/lib/rate-limit";
import { logger } from "@/lib/logger";
import type {
  ChatCompletionMessageParam,
  ChatCompletionTool,
} from "groq-sdk/resources/chat/completions";

const GROQ_TOOLS: ChatCompletionTool[] = [
  {
    type: "function",
    function: {
      name: "search_contacts",
      description: "Search for customer contacts in this workspace by name or email.",
      parameters: {
        type: "object",
        properties: { query: { type: "string", description: "Name or email keyword" } },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "create_task",
      description: "Create a reminder or follow-up task for a user and contact.",
      parameters: {
        type: "object",
        properties: {
          title: { type: "string", description: "Title of the task" },
          description: { type: "string", description: "Detailed description" },
          dueDateDaysFromNow: { type: "number", description: "Days from now the task is due" },
          contactName: { type: "string", description: "Name of the contact this task is associated with" },
        },
        required: ["title"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "update_opportunity",
      description: "Update the status or pipeline stage of an existing opportunity.",
      parameters: {
        type: "object",
        properties: {
          opportunityTitle: { type: "string", description: "Title of the opportunity to update" },
          status: {
            type: "string",
            description: "New status stage",
            enum: ["NEW", "QUALIFYING", "PROPOSAL", "NEGOTIATION", "WON", "LOST"],
          },
        },
        required: ["opportunityTitle", "status"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "send_whatsapp",
      description: "Send a WhatsApp message to a customer (real Meta API when configured, otherwise simulated).",
      parameters: {
        type: "object",
        properties: {
          contactName: { type: "string", description: "Name of the contact" },
          messageText: { type: "string", description: "The text content to send" },
        },
        required: ["contactName", "messageText"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "fetch_business_metrics",
      description: "Fetch aggregate live CRM KPIs (opportunities count, revenue pipeline, pending tasks).",
      parameters: { type: "object", properties: {}, required: [] },
    },
  },
];

type ToolArgs = Record<string, unknown>;
type ToolResult = Record<string, unknown>;

const str = (v: unknown) => (typeof v === "string" ? v : "");
const num = (v: unknown) => (typeof v === "number" ? v : 0);

async function executeTool(
  name: string,
  args: ToolArgs,
  ctx: TenantContext,
): Promise<ToolResult> {
  const { tenantId, userId } = ctx;

  switch (name) {
    case "search_contacts": {
      const query = str(args.query);
      const contacts = await db.contact.findMany({
        where: {
          tenantId,
          OR: [
            { name: { contains: query, mode: "insensitive" } },
            { email: { contains: query, mode: "insensitive" } },
          ],
        },
        take: 5,
      });
      return { success: true, count: contacts.length, contacts };
    }

    case "create_task": {
      const title = str(args.title);
      const description = str(args.description);
      const contactName = str(args.contactName);
      let contactId: string | undefined;
      if (contactName) {
        const contact = await db.contact.findFirst({
          where: { tenantId, name: { contains: contactName, mode: "insensitive" } },
        });
        if (contact) contactId = contact.id;
      }
      const days = num(args.dueDateDaysFromNow) || 1;
      const dueDate = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
      const task = await db.task.create({
        data: { title, description: description || "", dueDate, tenantId, contactId, userId },
      });
      await db.auditLog.create({
        data: {
          action: "CREATE_TASK_AI",
          details: `AI created task: "${title}" (Due: ${dueDate.toLocaleDateString()})`,
          tenantId,
          userId,
        },
      });
      return { success: true, taskId: task.id, title: task.title, dueDate: task.dueDate };
    }

    case "update_opportunity": {
      const opportunityTitle = str(args.opportunityTitle);
      const status = str(args.status);
      const opportunity = await db.opportunity.findFirst({
        where: { tenantId, title: { contains: opportunityTitle, mode: "insensitive" } },
      });
      if (!opportunity) {
        return { success: false, error: `Opportunity matching "${opportunityTitle}" not found.` };
      }
      const action = nextBestAction(status);
      const updated = await db.opportunity.update({
        where: { id: opportunity.id },
        data: { status: status as never, nextBestAction: action },
      });
      await db.auditLog.create({
        data: {
          action: "UPDATE_OPPORTUNITY_AI",
          details: `AI updated opportunity "${opportunity.title}" stage to ${status}`,
          tenantId,
          userId,
        },
      });
      return {
        success: true,
        opportunityId: updated.id,
        title: updated.title,
        newStatus: updated.status,
        nextBestAction: action,
      };
    }

    case "send_whatsapp": {
      const contactName = str(args.contactName);
      const messageText = str(args.messageText);
      const contact = await db.contact.findFirst({
        where: { tenantId, name: { contains: contactName, mode: "insensitive" } },
      });
      if (!contact) {
        return { success: false, error: `Contact "${contactName}" not found.` };
      }
      if (!contact.phone) {
        return { success: false, error: `Contact "${contact.name}" has no phone number.` };
      }
      const settings = await getResolvedSettings(tenantId);
      const result = await sendWhatsAppMessage(contact.phone, messageText, {
        accessToken: settings.whatsappAccessToken,
        phoneNumberId: settings.whatsappPhoneNumberId,
        configured: isWhatsAppConfigured(settings),
      });
      if (!result.success) {
        return { success: false, error: result.status };
      }
      await db.timelineEvent.create({
        data: {
          tenantId,
          contactId: contact.id,
          type: "whatsapp",
          direction: "outbound",
          title: "WhatsApp message sent by AI agent",
          body: messageText,
          sentiment: "neutral",
          intent: "sales",
          metadata: { messageId: result.messageId ?? null, simulated: !isWhatsAppConfigured(settings) },
        },
      });
      await db.auditLog.create({
        data: {
          action: "SEND_WHATSAPP_AI",
          details: `AI WhatsApp to ${contact.name}: "${messageText.slice(0, 40)}..." (${result.status})`,
          tenantId,
          userId,
        },
      });
      return { success: true, recipient: contact.name, status: result.status };
    }

    case "fetch_business_metrics": {
      const grouped = await db.opportunity.groupBy({
        by: ["status"],
        where: { tenantId },
        _count: { _all: true },
        _sum: { value: true },
      });
      let active = 0;
      let pipeline = 0;
      for (const row of grouped) {
        if (row.status !== "WON" && row.status !== "LOST") {
          active += row._count._all;
          pipeline += Number(row._sum.value ?? 0);
        }
      }
      const pendingTasksCount = await db.task.count({
        where: { tenantId, status: "PENDING" },
      });
      return {
        success: true,
        activeOpportunitiesCount: active,
        totalPipelineValue: pipeline,
        pendingTasksCount,
      };
    }

    default:
      return { success: false, error: "Unknown tool." };
  }
}

const SYSTEM_PROMPT =
  "You are DareXAI, an active AI Business Assistant for a business operations portal. You assist the business owner by using the provided tools to search contacts, update CRM pipelines, schedule follow-up tasks, trigger WhatsApp communications, and display aggregate database metrics. Keep replies concise and action-oriented. Be professional.";

export const POST = withAuth(async (req: NextRequest, ctx: TenantContext) => {
  const { tenantId, userId } = ctx;

  const rl = rateLimit(`agent:${clientIp(req)}:${userId}`, RATE_LIMITS.agentChat.limit, RATE_LIMITS.agentChat.windowMs);
  if (!rl.success) {
    return NextResponse.json({ error: "Rate limit exceeded. Please wait a moment." }, { status: 429 });
  }

  const parsed = parseBody(agentChatSchema, await req.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.issues }, { status: 400 });
  }
  const { message, conversationId } = parsed.data;

  let conversation = conversationId
    ? await db.conversation.findFirst({
        where: { id: conversationId, tenantId, userId },
      })
    : null;
  if (!conversation) {
    conversation = await db.conversation.create({
      data: { tenantId, userId, title: message.slice(0, 30) || "New Chat" },
    });
  }

  await db.message.create({
    data: { conversationId: conversation.id, sender: "user", text: message },
  });

  // Latest 20 messages, chronological (bug fix: previously first 15).
  const recentDesc = await db.message.findMany({
    where: { conversationId: conversation.id },
    orderBy: { createdAt: "desc" },
    take: 20,
  });
  const history = recentDesc.reverse();

  const { groq, settings } = await getGroqForTenant(tenantId);
  const encoder = new TextEncoder();
  const convId = conversation.id;

  const stream = new ReadableStream({
    async start(controller) {
      const emit = (obj: unknown) =>
        controller.enqueue(encoder.encode(JSON.stringify(obj) + "\n"));
      emit({ type: "meta", conversationId: convId });

      let replyText = "";
      try {
        if (!groq) {
          // Keyword mock agent (no Groq key): still executes real DB tools.
          replyText = await runMockAgent(message, ctx, emit);
        } else {
          replyText = await runGroqAgent(groq, settings.groqModel, history, message, ctx, emit);
        }
      } catch (err) {
        logger.error({ err }, "Agent chat failed");
        replyText = `Error: ${err instanceof Error ? err.message : "agent failed"}. Please try again.`;
        emit({ type: "text", text: replyText });
      }

      await db.message
        .create({
          data: { conversationId: convId, sender: "assistant", text: replyText },
        })
        .catch((e) => logger.error({ err: e }, "Failed to persist assistant reply"));
      controller.close();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
});

type Emit = (obj: unknown) => void;

async function streamWords(text: string, emit: Emit) {
  for (const word of text.split(" ")) {
    emit({ type: "text", text: word + " " });
    await new Promise((r) => setTimeout(r, 15));
  }
}

async function runGroqAgent(
  groq: NonNullable<Awaited<ReturnType<typeof getGroqForTenant>>["groq"]>,
  model: string,
  history: Array<{ sender: string; text: string }>,
  currentMessage: string,
  ctx: TenantContext,
  emit: Emit,
): Promise<string> {
  const payload: ChatCompletionMessageParam[] = [
    { role: "system", content: SYSTEM_PROMPT },
    ...history.slice(0, -1).map((m) => ({
      role: (m.sender === "assistant" ? "assistant" : "user") as "assistant" | "user",
      content: m.text,
    })),
    { role: "user", content: currentMessage },
  ];

  let completion = await groq.chat.completions.create({
    model,
    messages: payload,
    tools: GROQ_TOOLS,
    tool_choice: "auto",
    temperature: 0.2,
  });

  // Support multi-round tool use (bounded).
  for (let round = 0; round < 4; round++) {
    const choice = completion.choices[0];
    const toolCalls = choice?.message?.tool_calls;
    if (!toolCalls?.length) break;

    payload.push(choice.message);
    for (const call of toolCalls) {
      const args = JSON.parse(call.function.arguments || "{}") as ToolArgs;
      emit({ type: "tool", toolName: call.function.name, args });
      const result = await executeTool(call.function.name, args, ctx);
      payload.push({
        role: "tool",
        tool_call_id: call.id,
        content: JSON.stringify(result),
      });
    }
    completion = await groq.chat.completions.create({
      model,
      messages: payload,
      tools: GROQ_TOOLS,
      tool_choice: "auto",
      temperature: 0.2,
    });
  }

  const finalText = completion.choices[0]?.message?.content || "";
  await streamWords(finalText, emit);
  return finalText;
}

async function runMockAgent(
  message: string,
  ctx: TenantContext,
  emit: Emit,
): Promise<string> {
  emit({ type: "text", text: "*[Running in Mock Mode — no Groq API key configured]*\n\n" });
  const lower = message.toLowerCase();
  let replyText = "";

  const runTool = async (name: string, args: ToolArgs) => {
    emit({ type: "tool", toolName: name, args });
    return executeTool(name, args, ctx);
  };

  if (lower.includes("contact") || lower.includes("search")) {
    const result = await runTool("search_contacts", { query: "Alice" });
    const contacts = (result.contacts as Array<{ name: string }>) || [];
    replyText = `I ran a contact search. Found ${String(result.count ?? contacts.length)} matching contacts${contacts[0] ? `, e.g. ${contacts[0].name}` : ""}.`;
  } else if (lower.includes("task") || lower.includes("remind")) {
    const result = await runTool("create_task", {
      title: "Follow up from mock chat",
      description: "Created via Mock AI agent fallback",
      dueDateDaysFromNow: 2,
      contactName: "Alice Johnson",
    });
    replyText = `Created the task: "${String(result.title)}".`;
  } else if (lower.includes("metric") || lower.includes("pipeline") || lower.includes("dashboard")) {
    const result = await runTool("fetch_business_metrics", {});
    replyText = `Current pipeline: ${String(result.activeOpportunitiesCount)} active opportunities, $${Number(result.totalPipelineValue ?? 0).toLocaleString()} total value, ${String(result.pendingTasksCount)} pending tasks.`;
  } else if (lower.includes("whatsapp") || lower.includes("send message")) {
    const result = await runTool("send_whatsapp", {
      contactName: "Alice Johnson",
      messageText: "Hello Alice, following up on our call.",
    });
    replyText = result.success
      ? `WhatsApp message sent to Alice Johnson (${String(result.status)}).`
      : `Could not send WhatsApp: ${String(result.error)}`;
  } else if (lower.includes("opportunity") || lower.includes("stage")) {
    const result = await runTool("update_opportunity", {
      opportunityTitle: "AI Consultation",
      status: "PROPOSAL",
    });
    replyText = result.success
      ? `Updated opportunity stage to PROPOSAL. Next recommended action: "${String(result.nextBestAction)}".`
      : `Could not update opportunity: ${String(result.error)}`;
  } else {
    replyText =
      "Hello! I am your AI Business Agent. Ask me to search contacts, create tasks, update CRM opportunities, fetch business metrics, or send WhatsApp messages. Configure a Groq API key (Settings or GROQ_API_KEY) for full AI reasoning — DB tools work regardless.";
  }

  await streamWords(replyText, emit);
  return replyText;
}
