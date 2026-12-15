import { NextResponse } from "next/server";
import { withAuth } from "@/lib/protected-route";
import { db } from "@/lib/db";
import { paginationSchema, parseBody } from "@/lib/validation";
import { z } from "zod";

function pageParams(req: Request) {
  const sp = Object.fromEntries(new URL(req.url).searchParams);
  const parsed = paginationSchema.safeParse(sp);
  return parsed.success ? parsed.data : { page: 1, limit: 50, q: undefined };
}

export const GET = withAuth(async (req, ctx) => {
  const { page, limit } = pageParams(req);
  const sp = new URL(req.url).searchParams;
  const contactId = sp.get("contactId");
  const type = sp.get("type");

  const where = {
    tenantId: ctx.tenantId,
    ...(contactId ? { contactId } : {}),
    ...(type ? { type } : {}),
  };
  const [events, total] = await Promise.all([
    db.timelineEvent.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * limit,
      take: limit,
    }),
    db.timelineEvent.count({ where }),
  ]);

  // Hydrate contact names for display.
  const contactIds = Array.from(new Set(events.map((e) => e.contactId)));
  const contacts = await db.contact.findMany({
    where: { id: { in: contactIds }, tenantId: ctx.tenantId },
    select: { id: true, name: true },
  });
  const contactMap = new Map(contacts.map((c) => [c.id, c.name]));
  const enriched = events.map((e) => ({
    ...e,
    contactName: contactMap.get(e.contactId) || "Unknown Customer",
  }));

  return NextResponse.json(enriched, {
    headers: {
      "X-Total-Count": String(total),
      "X-Page": String(page),
      "X-Limit": String(limit),
    },
  });
});

const createSchema = z.object({
  contactId: z.uuid(),
  type: z.string().trim().min(1).max(40).default("note"),
  direction: z.enum(["inbound", "outbound", "internal"]).default("internal"),
  title: z.string().trim().min(1).max(240),
  body: z.string().trim().min(1).max(10000),
  sentiment: z.string().max(40).optional(),
  intent: z.string().max(40).optional(),
});

export const POST = withAuth(async (req, ctx) => {
  const parsed = parseBody(createSchema, await req.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.issues }, { status: 400 });
  }
  const d = parsed.data;
  const contact = await db.contact.findFirst({
    where: { id: d.contactId, tenantId: ctx.tenantId },
  });
  if (!contact) {
    return NextResponse.json({ error: "Contact not found" }, { status: 404 });
  }
  const event = await db.timelineEvent.create({
    data: {
      tenantId: ctx.tenantId,
      contactId: d.contactId,
      type: d.type,
      direction: d.direction,
      title: d.title,
      body: d.body,
      sentiment: d.sentiment || null,
      intent: d.intent || null,
    },
  });
  return NextResponse.json(event, { status: 201 });
});
