import { logger } from "./logger";

/**
 * Transactional email via Resend (HTTPS API, no SDK dependency).
 * Without RESEND_API_KEY: log-only mode (development/testing).
 * In production, email-dependent flows (verification, reset, invites)
 * require a configured key — `assertProductionEnv` callers should set it.
 */
export async function sendEmail(opts: {
  to: string;
  subject: string;
  html: string;
  text?: string;
}): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    logger.warn(
      { to: opts.to, subject: opts.subject },
      "Email not sent (RESEND_API_KEY unset) — log-only mode",
    );
    if (process.env.NODE_ENV !== "production") {
      // Dev convenience: surface the action link in server logs only.
      logger.warn({ link: firstLink(opts.html) }, "Dev email link");
    }
    return false;
  }

  const from =
    process.env.EMAIL_FROM || "DareXAI <onboarding@resend.dev>";
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [opts.to],
        subject: opts.subject,
        html: opts.html,
        text: opts.text,
      }),
    });
    if (!res.ok) {
      logger.error({ status: res.status, to: opts.to }, "Resend send failed");
      return false;
    }
    return true;
  } catch (err) {
    logger.error({ err }, "Resend send threw");
    return false;
  }
}

function firstLink(html: string): string | undefined {
  const m = html.match(/href="([^"]+)"/);
  return m?.[1];
}

function layout(title: string, body: string): string {
  return `<div style="font-family:system-ui,sans-serif;max-width:560px;margin:0 auto">
    <h1 style="font-size:20px">${title}</h1>${body}
    <p style="color:#6b7280;font-size:12px;margin-top:32px">DareXAI — Autonomous Agentic Operations CRM</p>
  </div>`;
}

export const emailTemplates = {
  verifyEmail(url: string) {
    return {
      subject: "Verify your DareXAI email",
      html: layout(
        "Verify your email",
        `<p>Confirm your email address to activate your DareXAI workspace:</p>
         <p><a href="${url}" style="display:inline-block;background:#111827;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none">Verify email</a></p>
         <p>If you did not create this account, ignore this email.</p>`,
      ),
    };
  },
  resetPassword(url: string) {
    return {
      subject: "Reset your DareXAI password",
      html: layout(
        "Reset your password",
        `<p>We received a password reset request for your DareXAI account:</p>
         <p><a href="${url}" style="display:inline-block;background:#111827;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none">Reset password</a></p>
         <p>If you did not request this, ignore this email — your password will not change.</p>`,
      ),
    };
  },
  invitation(inviteUrl: string, orgName: string, inviterName: string) {
    return {
      subject: `Join ${orgName} on DareXAI`,
      html: layout(
        `Join ${orgName}`,
        `<p>${inviterName} invited you to the <strong>${orgName}</strong> workspace on DareXAI.</p>
         <p><a href="${inviteUrl}" style="display:inline-block;background:#111827;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none">Accept invitation</a></p>`,
      ),
    };
  },
};
