import Groq from "groq-sdk";
import { z } from "zod";
import { getResolvedSettings, isAiConfigured } from "./settings";
import { logger } from "./logger";

/**
 * AI service layer.
 * Models are env-configurable (`GROQ_MODEL`, `GROQ_FAST_MODEL`) because
 * providers deprecate models on a schedule — e.g. Groq shut down
 * `llama-3.3-70b-versatile` on 2026-08-16 in favour of `openai/gpt-oss-120b`.
 * Defaults live in lib/env.ts; per-tenant overrides live in Settings.
 */

export async function getGroqForTenant(tenantId?: string | null) {
  const settings = await getResolvedSettings(tenantId);
  if (!isAiConfigured(settings)) return { groq: null, settings };
  return {
    groq: new Groq({ apiKey: settings.groqApiKey as string }),
    settings,
  };
}

const classificationSchema = z.object({
  sentiment: z.enum(["positive", "neutral", "negative"]).default("neutral"),
  intent: z.enum(["sales", "support", "complaint", "general"]).default("general"),
  summary: z.string().default(""),
});

export type MessageClassification = z.infer<typeof classificationSchema>;

export function keywordClassify(text: string): MessageClassification {
  const lower = text.toLowerCase();
  let sentiment: MessageClassification["sentiment"] = "neutral";
  let intent: MessageClassification["intent"] = "general";
  if (/\b(broke|broken|fail|failing|error|bug|wrong|angry|frustrated)\b/.test(lower)) {
    intent = "complaint";
    sentiment = "negative";
  } else if (/\b(invoice|pay|payment|renew|billing)\b/.test(lower)) {
    intent = "support";
    sentiment = "positive";
  } else if (/\b(buy|pricing|price|enterprise|demo|quote|purchase)\b/.test(lower)) {
    intent = "sales";
    sentiment = "positive";
  }
  return { sentiment, intent, summary: text.slice(0, 200) };
}

export async function classifyMessage(
  text: string,
  tenantId?: string | null,
): Promise<MessageClassification> {
  const { groq, settings } = await getGroqForTenant(tenantId);
  if (!groq) return keywordClassify(text);
  try {
    const completion = await groq.chat.completions.create({
      model: settings.groqFastModel,
      messages: [
        {
          role: "user",
          content: `Analyze this customer WhatsApp message: "${text}".
Classify sentiment ("positive"|"neutral"|"negative"), intent ("sales"|"support"|"complaint"|"general"),
and give a one-sentence summary. Respond with strict JSON only:
{"sentiment": string, "intent": string, "summary": string}`,
        },
      ],
      response_format: { type: "json_object" },
      temperature: 0.1,
    });
    const raw = completion.choices[0]?.message?.content || "{}";
    return classificationSchema.parse(JSON.parse(raw));
  } catch (err) {
    logger.warn({ err }, "AI classification failed, keyword fallback");
    return keywordClassify(text);
  }
}

export interface LeadQualification {
  score: number;
  reasoning: string;
  source: "ai" | "mock" | "fallback";
}

export function keywordQualify(notes: string | undefined): LeadQualification {
  const lower = (notes || "").toLowerCase();
  if (lower.includes("budget") || lower.includes("enterprise") || lower.includes("immediate") || lower.includes("45k")) {
    return {
      score: 88,
      reasoning: "Lead indicates enterprise scale and immediate timeline with substantial budget.",
      source: "mock",
    };
  }
  if (lower.includes("student") || lower.includes("free") || lower.includes("cheap")) {
    return {
      score: 32,
      reasoning: "Lead is budget-sensitive or educational profile, low commercial fit.",
      source: "mock",
    };
  }
  return {
    score: 72,
    reasoning: "Standard interest profile. Fits mid-market commercial tier.",
    source: "mock",
  };
}

const qualificationSchema = z.object({
  score: z.coerce.number().min(0).max(100).default(50),
  reasoning: z.string().default(""),
});

export async function qualifyLead(
  input: { name: string; email: string; notes?: string },
  tenantId?: string | null,
): Promise<LeadQualification> {
  const { groq, settings } = await getGroqForTenant(tenantId);
  if (!groq) return keywordQualify(input.notes);
  try {
    const completion = await groq.chat.completions.create({
      model: settings.groqModel,
      messages: [
        {
          role: "user",
          content: `Score this business lead 0-100 for commercial sales potential.
Strict JSON only: {"score": number, "reasoning": string}
Lead: name=${input.name}, email=${input.email}, notes=${input.notes || "No description provided."}`,
        },
      ],
      response_format: { type: "json_object" },
      temperature: 0.1,
    });
    const raw = completion.choices[0]?.message?.content || "{}";
    const parsed = qualificationSchema.parse(JSON.parse(raw));
    return { score: Math.round(parsed.score), reasoning: parsed.reasoning, source: "ai" };
  } catch (err) {
    logger.warn({ err }, "AI qualification failed, fallback score");
    return { score: 60, reasoning: "Fallback score. AI qualification unavailable.", source: "fallback" };
  }
}
