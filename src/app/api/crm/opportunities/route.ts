import { NextResponse } from "next/server";
import { withAuth } from "@/lib/protected-route";
import { db } from "@/lib/db";
import { nextBestAction } from "@/lib/crm-logic";
import {
  opportunityCreateSchema,
  opportunityUpdateSchema,
  paginationSchema,
  parseBody,
} from "@/lib/validation";

function pageParams(req: Request) {
  const sp = Object.fromEntries(new URL(req.url).searchParams);
  const parsed = paginationSchema.safeParse(sp);
  return parsed.success ? parsed.data : { page: 1, limit: 50, q: undefined };
}

/** Prisma Decimal does not JSON-serialize as a number — normalise for clients. */
function serialize<T extends { value: unknown }>(opp: T) {
  return { ...opp, value: Number(opp.value) };
}

export const GET = withAuth(async (req, ctx) => {
  const { page, limit, q } = pageParams(req);
  const where = {
    tenantId: ctx.tenantId,
    ...(q ? { title: { contains: q, mode: "insensitive" as const } } : {}),
  };
  const [opps, total] = await Promise.all([
    db.opportunity.findMany({
      where,
      include: { contact: true },
      orderBy: { updatedAt: "desc" },
      skip: (page - 1) * limit,
      take: limit,
    }),
    db.opportunity.count({ where }),
  ]);
  return NextResponse.json(opps.map(serialize), {
    headers: {
      "X-Total-Count": String(total),
      "X-Page": String(page),
      "X-Limit": String(limit),
    },
  });
});

export const POST = withAuth(async (req, ctx) => {
  const parsed = parseBody(opportunityCreateSchema, await req.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.issues }, { status: 400 });
  }
  const { title, value, status, contactId } = parsed.data;

  const contact = await db.contact.findFirst({
    where: { id: contactId, tenantId: ctx.tenantId },
  });
  if (!contact) {
    return NextResponse.json({ error: "Contact not found or access denied" }, { status: 404 });
  }

  const opportunity = await db.opportunity.create({
    data: {
      title,
      value,
      status,
      contactId,
      tenantId: ctx.tenantId,
      nextBestAction: nextBestAction(status),
    },
  });
  await db.auditLog.create({
    data: {
      action: "CREATE_OPPORTUNITY",
      details: `Created opportunity "${title}" ($${value})`,
      tenantId: ctx.tenantId,
      userId: ctx.userId,
    },
  });
  return NextResponse.json(serialize(opportunity), { status: 201 });
});

export const PUT = withAuth(async (req, ctx) => {
  const parsed = parseBody(opportunityUpdateSchema, await req.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.issues }, { status: 400 });
  }
  const { id, status, title, value } = parsed.data;

  const existing = await db.opportunity.findFirst({
    where: { id, tenantId: ctx.tenantId },
  });
  if (!existing) {
    return NextResponse.json({ error: "Opportunity not found or access denied" }, { status: 404 });
  }

  const updated = await db.opportunity.update({
    where: { id },
    data: {
      ...(status ? { status, nextBestAction: nextBestAction(status) } : {}),
      ...(title ? { title } : {}),
      ...(value !== undefined ? { value } : {}),
    },
  });
  await db.auditLog.create({
    data: {
      action: "UPDATE_OPPORTUNITY",
      details: `Updated opportunity "${existing.title}"${status ? ` to stage: ${status}` : ""}`,
      tenantId: ctx.tenantId,
      userId: ctx.userId,
    },
  });
  return NextResponse.json(serialize(updated));
});
