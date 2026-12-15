import { z } from "zod";
import { CONTACT_STATUSES, OPPORTUNITY_STATUSES, TASK_STATUSES } from "./crm-logic";

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  q: z.string().trim().max(120).optional(),
});

export const contactCreateSchema = z.object({
  name: z.string().trim().min(1).max(160),
  email: z.email().max(320).optional().or(z.literal("").transform(() => undefined)),
  phone: z.string().trim().max(40).optional(),
  status: z.enum(CONTACT_STATUSES).default("LEAD"),
});

export const contactUpdateSchema = contactCreateSchema.partial();

export const opportunityCreateSchema = z.object({
  title: z.string().trim().min(1).max(200),
  value: z.coerce.number().positive().max(1_000_000_000),
  status: z.enum(OPPORTUNITY_STATUSES).default("NEW"),
  contactId: z.uuid(),
});

export const opportunityUpdateSchema = z.object({
  id: z.uuid(),
  status: z.enum(OPPORTUNITY_STATUSES).optional(),
  title: z.string().trim().min(1).max(200).optional(),
  value: z.coerce.number().positive().max(1_000_000_000).optional(),
});

export const taskCreateSchema = z.object({
  title: z.string().trim().min(1).max(240),
  description: z.string().max(4000).optional(),
  dueDate: z.iso.datetime().optional(),
  contactId: z.uuid().optional(),
  userId: z.uuid().optional(),
});

export const taskUpdateSchema = z.object({
  id: z.uuid(),
  title: z.string().trim().min(1).max(240).optional(),
  description: z.string().max(4000).optional(),
  status: z.enum(TASK_STATUSES).optional(),
  dueDate: z.iso.datetime().nullable().optional(),
});

export const whatsappSendSchema = z.object({
  contactId: z.uuid(),
  messageText: z.string().trim().min(1).max(4096),
});

export const automationTriggerSchema = z.object({
  name: z.string().trim().min(1).max(160),
  email: z.email().max(320),
  phone: z.string().trim().max(40).optional(),
  notes: z.string().max(8000).optional(),
});

export const agentChatSchema = z.object({
  message: z.string().trim().min(1).max(8000),
  conversationId: z.uuid().optional(),
});

// Keep in sync with AI_PROVIDER_IDS in src/lib/ai-providers.ts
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

export const settingsUpdateSchema = z.object({
  // Legacy Groq fields (kept for API back-compat; maps onto provider=groq)
  groqApiKey: z.string().trim().min(8).max(512).optional(),
  clearGroqApiKey: z.boolean().optional(),
  groqModel: z.string().trim().min(1).max(200).optional(),
  // Unified multi-provider AI fields
  aiProvider: z.enum(AI_PROVIDER_IDS).optional(),
  aiApiKey: z.string().trim().min(8).max(4096).optional(),
  clearAiApiKey: z.boolean().optional(),
  // Empty string clears the tenant override (handler maps "" -> null).
  aiModel: z.string().trim().max(200).optional(),
  aiFastModel: z.string().trim().max(200).optional(),
  aiBaseUrl: z.string().trim().max(2048).optional(),
  whatsappAccessToken: z.string().trim().min(8).max(2048).optional(),
  clearWhatsappAccessToken: z.boolean().optional(),
  whatsappPhoneNumberId: z.string().trim().max(64).optional(),
  whatsappAutoReply: z.boolean().optional(),
});

export const aiTestSchema = z.object({
  aiProvider: z.enum(AI_PROVIDER_IDS).optional(),
  aiApiKey: z.string().trim().min(1).max(4096).optional(),
  aiModel: z.string().trim().min(1).max(200).optional(),
  aiFastModel: z.string().trim().min(1).max(200).optional(),
  aiBaseUrl: z.string().trim().max(2048).optional(),
});

/** Parse JSON body with a schema; returns Zod issues instead of throwing raw errors to clients. */
export function parseBody<T extends z.ZodTypeAny>(
  schema: T,
  body: unknown,
): { success: true; data: z.infer<T> } | { success: false; issues: string } {
  const result = schema.safeParse(body ?? {});
  if (!result.success) {
    return {
      success: false,
      issues: result.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "),
    };
  }
  return { success: true, data: result.data };
}
