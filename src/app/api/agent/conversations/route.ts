import { NextResponse } from "next/server";
import { withAuth } from "@/lib/protected-route";
import { db } from "@/lib/db";

export const GET = withAuth(async (req, ctx) => {
  const limitParam = Number(new URL(req.url).searchParams.get("limit") || 50);
  const take = Number.isFinite(limitParam) ? Math.min(Math.max(limitParam, 1), 200) : 50;
  const conversations = await db.conversation.findMany({
    where: { tenantId: ctx.tenantId, userId: ctx.userId },
    orderBy: { updatedAt: "desc" },
    take,
  });
  return NextResponse.json(conversations);
});
