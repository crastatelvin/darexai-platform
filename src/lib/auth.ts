import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { organization } from "better-auth/plugins";
import { db } from "./db";
import { sendEmail, emailTemplates } from "./email";
import { appUrl, isBuildPhase } from "./env";
import { logger } from "./logger";
import crypto from "node:crypto";

function slugify(input: string): string {
  return (
    input
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "workspace"
  );
}

/**
 * Better Auth server configuration — production authentication.
 * - Email/password with verification + password reset (via email service)
 * - Google OAuth (only registered when credentials are configured)
 * - Organizations plugin = multi-tenant workspaces with owner/admin/member
 *   roles and email invitations
 * - Database hook: every new user gets a personal workspace (owner) so the
 *   app is usable immediately; session hook activates that workspace.
 */
const googleConfigured =
  !!process.env.GOOGLE_CLIENT_ID && !!process.env.GOOGLE_CLIENT_SECRET;

if (
  process.env.NODE_ENV === "production" &&
  !isBuildPhase() &&
  !process.env.BETTER_AUTH_SECRET
) {
  throw new Error(
    "BETTER_AUTH_SECRET is required in production (min 32 chars). Generate: openssl rand -base64 32",
  );
}

export const auth = betterAuth({
  secret: process.env.BETTER_AUTH_SECRET || "dev-only-insecure-secret-change-me-32chars",
  baseURL: appUrl(),
  database: prismaAdapter(db, { provider: "postgresql" }),
  emailAndPassword: {
    enabled: true,
    // Explicit env wins (set REQUIRE_EMAIL_VERIFICATION=false on Fly until
    // Resend is configured, so signups are not stranded unverified);
    // otherwise required in production.
    requireEmailVerification: process.env.REQUIRE_EMAIL_VERIFICATION
      ? process.env.REQUIRE_EMAIL_VERIFICATION === "true"
      : process.env.NODE_ENV === "production",
    minPasswordLength: 10,
    maxPasswordLength: 128,
    sendResetPassword: async ({ user, url }) => {
      const t = emailTemplates.resetPassword(url);
      await sendEmail({ to: user.email, subject: t.subject, html: t.html });
    },
  },
  emailVerification: {
    sendVerificationEmail: async ({ user, url }) => {
      const t = emailTemplates.verifyEmail(url);
      await sendEmail({ to: user.email, subject: t.subject, html: t.html });
    },
    autoSignInAfterVerification: true,
  },
  socialProviders: googleConfigured
    ? {
        google: {
          clientId: process.env.GOOGLE_CLIENT_ID as string,
          clientSecret: process.env.GOOGLE_CLIENT_SECRET as string,
        },
      }
    : undefined,
  databaseHooks: {
    user: {
      create: {
        after: async (user) => {
          // Auto-provision a personal workspace for every new account.
          const existing = await db.member.findFirst({
            where: { userId: user.id },
          });
          if (existing) return;
          const baseName = `${user.name || "Workspace"} workspace`.replace(
            /\s+workspace\s+workspace$/i,
            " workspace",
          );
          const org = await db.organization.create({
            data: {
              name: baseName,
              slug: `${slugify(baseName)}-${crypto.randomBytes(3).toString("hex")}`,
            },
          });
          await db.member.create({
            data: { organizationId: org.id, userId: user.id, role: "owner" },
          });
          // Seed demo CRM data only outside production so real workspaces
          // start clean (matches pre-upgrade behaviour for Google users).
          if (process.env.NODE_ENV !== "production") {
            try {
              const { seedTenantData } = await import("./seed");
              await seedTenantData(org.id);
            } catch (err) {
              logger.error({ err }, "Failed to seed demo data for new workspace");
            }
          }
        },
      },
    },
    session: {
      create: {
        before: async (session) => {
          const membership = await db.member.findFirst({
            where: { userId: session.userId },
            orderBy: { createdAt: "asc" },
          });
          if (!membership) return { data: session };
          return {
            data: {
              ...session,
              activeOrganizationId: membership.organizationId,
            },
          };
        },
      },
    },
  },
  plugins: [
    organization({
      sendInvitationEmail: async (data) => {
        const url = `${appUrl()}/accept-invitation?id=${data.id}`;
        const t = emailTemplates.invitation(
          url,
          data.organization.name,
          data.inviter.user.name || "A teammate",
        );
        await sendEmail({ to: data.email, subject: t.subject, html: t.html });
      },
    }),
  ],
  rateLimit: {
    enabled: true,
    window: 60,
    max: 100,
  },
});

export type AuthSession = typeof auth.$Infer.Session;
