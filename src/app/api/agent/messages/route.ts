import { NextResponse } from "next/server";
import { withAuth } from "@/lib/protected-route";
import { db } from "@/lib/db";

export const GET = withAuth(async (req, ctx) => {
  const conversationId = new URL(req.url).searchParams.get("conversationId");
  if (!conversationId) {
    return NextResponse.json({ error: "conversationId is required" }, { status: 400 });
  }
  const conversation = await db.conversation.findFirst({
    where: { id: conversationId, tenantId: ctx.tenantId, userId: ctx.userId },
  });
  if (!conversation) {
    return NextResponse.json({ error: "Conversation not found" }, { status: 404 });
  }
  const messages = await db.message.findMany({
    where: { conversationId },
    orderBy: { createdAt: "asc" },
    take: 200,
  });
  return NextResponse.json(messages);
});
