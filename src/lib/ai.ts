import { z } from "zod";
import {
  chatCompletion,
  getTenantAIConfig,
} from "./ai-providers";
import { logger } from "./logger";

/**
 * AI task services (classification, lead qualification) built on the
 * multi-provider layer in ai-providers.ts. Provider/model selection is
 * per-workspace (Settings) with platform-env fallback; keyword fallbacks
 * keep behaviour sane when no provider is configured.
 */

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
  const config = await getTenantAIConfig(tenantId);
  if (!config.configured) return keywordClassify(text);
  // Classification runs on the fast tier (cheap + quick); reasoning tasks use the main model.
  const fastConfig = { ...config, model: config.fastModel };
  try {
    const result = await chatCompletion(fastConfig, {
      messages: [
        {
          role: "user",
          content: `Analyze this customer WhatsApp message: "${text}".
Classify sentiment ("positive"|"neutral"|"negative"), intent ("sales"|"support"|"complaint"|"general"),
and give a one-sentence summary. Respond with strict JSON only:
{"sentiment": string, "intent": string, "summary": string}`,
        },
      ],
      temperature: 0.1,
      jsonMode: true,
      maxTokens: 256,
    });
    return classificationSchema.parse(JSON.parse(result.text || "{}"));
  } catch (err) {
    logger.warn({ err, provider: config.provider }, "AI classification failed, keyword fallback");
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
  const config = await getTenantAIConfig(tenantId);
  if (!config.configured) return keywordQualify(input.notes);
  try {
    const result = await chatCompletion(config, {
      messages: [
        {
          role: "user",
          content: `Score this business lead 0-100 for commercial sales potential.
Strict JSON only: {"score": number, "reasoning": string}
Lead: name=${input.name}, email=${input.email}, notes=${input.notes || "No description provided."}`,
        },
      ],
      temperature: 0.1,
      jsonMode: true,
      maxTokens: 512,
    });
    const parsed = qualificationSchema.parse(JSON.parse(result.text || "{}"));
    return { score: Math.round(parsed.score), reasoning: parsed.reasoning, source: "ai" };
  } catch (err) {
    logger.warn({ err, provider: config.provider }, "AI qualification failed, fallback score");
    return { score: 60, reasoning: "Fallback score. AI qualification unavailable.", source: "fallback" };
  }
}
