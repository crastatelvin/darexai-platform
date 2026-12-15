import { z } from "zod";

/**
 * Server environment validation.
 * - Parsed lazily (never at import time during `next build` page-data collection).
 * - In production, missing/insecure critical values throw with a clear message
 *   instead of silently falling back to insecure defaults.
 */

const serverEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  BETTER_AUTH_SECRET: z
    .string()
    .min(32, "BETTER_AUTH_SECRET must be at least 32 characters")
    .optional(),
  BETTER_AUTH_URL: z.url().optional(),
  NEXT_PUBLIC_APP_URL: z.url().optional(),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  RESEND_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().optional(),
  GROQ_API_KEY: z.string().optional(),
  GROQ_MODEL: z.string().optional(),
  GROQ_FAST_MODEL: z.string().optional(),
  SETTINGS_ENCRYPTION_KEY: z.string().optional(),
  WHATSAPP_APP_SECRET: z.string().optional(),
  WHATSAPP_VERIFY_TOKEN: z.string().optional(),
  WHATSAPP_ACCESS_TOKEN: z.string().optional(),
  WHATSAPP_PHONE_NUMBER_ID: z.string().optional(),
  WHATSAPP_GRAPH_VERSION: z.string().optional(),
  WHATSAPP_AUTO_REPLY: z.string().optional(),
  LOG_LEVEL: z.string().optional(),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

let cached: ServerEnv | null = null;

export function isBuildPhase(): boolean {
  return process.env.NEXT_PHASE === "phase-production-build";
}

export function getServerEnv(): ServerEnv {
  if (cached) return cached;
  const parsed = serverEnvSchema.safeParse(process.env);
  if (!parsed.success) {
    throw new Error(`Invalid server environment: ${JSON.stringify(parsed.error.flatten().fieldErrors)}`);
  }
  cached = parsed.data;
  return cached;
}

/** Fail-fast production checks. Call from instrumentation / first request, not at build. */
export function assertProductionEnv(): void {
  if (process.env.NODE_ENV !== "production" || isBuildPhase()) return;
  const env = getServerEnv();
  const missing: string[] = [];
  if (!env.BETTER_AUTH_SECRET) missing.push("BETTER_AUTH_SECRET");
  if (!env.BETTER_AUTH_URL && !env.NEXT_PUBLIC_APP_URL) missing.push("BETTER_AUTH_URL/NEXT_PUBLIC_APP_URL");
  if (missing.length > 0) {
    throw new Error(`Production environment missing required variables: ${missing.join(", ")}`);
  }
}

export function appUrl(): string {
  return (
    process.env.BETTER_AUTH_URL ||
    process.env.NEXT_PUBLIC_APP_URL ||
    "http://localhost:3000"
  ).replace(/\/$/, "");
}

export function groqModel(): string {
  // llama-3.3-70b-versatile was shut down by Groq on 2026-08-16.
  return process.env.GROQ_MODEL || "openai/gpt-oss-120b";
}

export function groqFastModel(): string {
  return process.env.GROQ_FAST_MODEL || "openai/gpt-oss-20b";
}

export function whatsappGraphVersion(): string {
  return process.env.WHATSAPP_GRAPH_VERSION || "v22.0";
}
