import { auth } from "@/lib/auth";
import { toNextJsHandler } from "better-auth/next-js";

/**
 * Better Auth handler — sign-in/up, Google OAuth, email verification,
 * password reset, sign-out, organization invites, etc.
 * All flows: /api/auth/<better-auth-endpoint>
 */
export const { GET, POST } = toNextJsHandler(auth);
