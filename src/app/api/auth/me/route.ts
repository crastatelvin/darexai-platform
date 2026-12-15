import { NextResponse } from "next/server";
import { withAuth } from "@/lib/protected-route";
import { db } from "@/lib/db";

/** Current user + active workspace profile (used by dashboard layout). */
export const GET = withAuth(async (_req, ctx) => {
  const org = await db.organization.findUnique({
    where: { id: ctx.tenantId },
    select: { id: true, name: true, slug: true },
  });
  return NextResponse.json({
    id: ctx.userId,
    email: ctx.email,
    name: ctx.name,
    role: ctx.role,
    tenant: org ? { id: org.id, name: org.name, slug: org.slug } : null,
  });
});
