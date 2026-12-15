import { headers } from "next/headers";
import { auth } from "./auth";
import { db } from "./db";
import { logger } from "./logger";

export type Role = "owner" | "admin" | "member";

export interface TenantContext {
  userId: string;
  tenantId: string;
  role: Role;
  email: string;
  name: string;
}

const ROLE_RANK: Record<string, number> = { member: 1, admin: 2, owner: 3 };

export function roleAtLeast(actual: string, minimum: Role): boolean {
  return (ROLE_RANK[actual] ?? 0) >= ROLE_RANK[minimum];
}

/**
 * Resolve the authenticated Better Auth session to a tenant context.
 * tenantId = active organization (set by the session-create hook), falling
 * back to the user's earliest membership. Returns null when unauthenticated
 * or when the user has no workspace yet.
 */
export async function getTenantContext(): Promise<TenantContext | null> {
  try {
    const session = await auth.api.getSession({
      headers: await headers(),
    });
    if (!session?.user) return null;

    const activeOrgId = (
      session.session as unknown as { activeOrganizationId?: string }
    ).activeOrganizationId;

    const membership = activeOrgId
      ? await db.member.findFirst({
          where: { userId: session.user.id, organizationId: activeOrgId },
        })
      : await db.member.findFirst({
          where: { userId: session.user.id },
          orderBy: { createdAt: "asc" },
        });

    if (!membership) return null;

    return {
      userId: session.user.id,
      tenantId: membership.organizationId,
      role: (membership.role as Role) || "member",
      email: session.user.email,
      name: session.user.name,
    };
  } catch (err) {
    logger.error({ err }, "getTenantContext failed");
    return null;
  }
}
