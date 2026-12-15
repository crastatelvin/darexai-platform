/**
 * Runs once when the server boots. Fails fast on missing production
 * secrets instead of falling back to insecure defaults, and warns when
 * email-dependent flows (verification/reset/invites) cannot send mail.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { assertProductionEnv } = await import("@/lib/env");
  const { logger } = await import("@/lib/logger");
  try {
    assertProductionEnv();
  } catch (err) {
    logger.fatal({ err }, "Production environment validation failed — refusing to start insecurely");
    throw err;
  }
  if (process.env.NODE_ENV === "production" && !process.env.RESEND_API_KEY) {
    logger.warn(
      "RESEND_API_KEY unset: email verification, password reset and invitations will be log-only. Set it before accepting real signups.",
    );
  }
}
