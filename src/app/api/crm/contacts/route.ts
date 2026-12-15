import { NextResponse } from "next/server";
import { withAuth } from "@/lib/protected-route";
import { db } from "@/lib/db";
import {
  contactCreateSchema,
  contactUpdateSchema,
  paginationSchema,
  parseBody,
} from "@/lib/validation";
import { z } from "zod";

function pageParams(req: Request) {
  const sp = Object.fromEntries(new URL(req.url).searchParams);
  const parsed = paginationSchema.safeParse(sp);
  return parsed.success ? parsed.data : { page: 1, limit: 50, q: undefined };
}

function listResponse(data: unknown[], total: number, page: number, limit: number) {
  return NextResponse.json(data, {
    headers: {
      "X-Total-Count": String(total),
      "X-Page": String(page),
      "X-Limit": String(limit),
    },
  });
}

export const GET = withAuth(async (req, ctx) => {
  const { page, limit, q } = pageParams(req);
  const where = {
    tenantId: ctx.tenantId,
    ...(q
      ? {
          OR: [
            { name: { contains: q, mode: "insensitive" as const } },
            { email: { contains: q, mode: "insensitive" as const } },
            { phone: { contains: q } },
          ],
        }
      : {}),
  };
  const [contacts, total] = await Promise.all([
    db.contact.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * limit,
      take: limit,
    }),
    db.contact.count({ where }),
  ]);
  return listResponse(contacts, total, page, limit);
});

export const POST = withAuth(async (req, ctx) => {
  const parsed = parseBody(contactCreateSchema, await req.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.issues }, { status: 400 });
  }
  const { name, email, phone, status } = parsed.data;

  if (email) {
    const dup = await db.contact.findFirst({
      where: { tenantId: ctx.tenantId, email },
    });
    if (dup) {
      return NextResponse.json(
        { error: "A contact with this email already exists in this workspace" },
        { status: 409 },
      );
    }
  }

  const contact = await db.contact.create({
    data: { name, email: email || null, phone: phone || null, status, tenantId: ctx.tenantId },
  });
  await db.auditLog.create({
    data: {
      action: "CREATE_CONTACT",
      details: `Created contact "${name}" (${status})`,
      tenantId: ctx.tenantId,
      userId: ctx.userId,
    },
  });
  return NextResponse.json(contact, { status: 201 });
});

const updateBody = contactUpdateSchema.extend({ id: z.uuid() });

export const PUT = withAuth(async (req, ctx) => {
  const parsed = parseBody(updateBody, await req.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.issues }, { status: 400 });
  }
  const { id, ...data } = parsed.data;
  const existing = await db.contact.findFirst({
    where: { id, tenantId: ctx.tenantId },
  });
  if (!existing) {
    return NextResponse.json({ error: "Contact not found" }, { status: 404 });
  }
  const contact = await db.contact.update({ where: { id }, data });
  await db.auditLog.create({
    data: {
      action: "UPDATE_CONTACT",
      details: `Updated contact "${contact.name}"`,
      tenantId: ctx.tenantId,
      userId: ctx.userId,
    },
  });
  return NextResponse.json(contact);
});

export const DELETE = withAuth(
  async (req, ctx) => {
    const id = new URL(req.url).searchParams.get("id");
    if (!id) {
      return NextResponse.json({ error: "id query parameter is required" }, { status: 400 });
    }
    const existing = await db.contact.findFirst({
      where: { id, tenantId: ctx.tenantId },
    });
    if (!existing) {
      return NextResponse.json({ error: "Contact not found" }, { status: 404 });
    }
    await db.contact.delete({ where: { id } });
    await db.auditLog.create({
      data: {
        action: "DELETE_CONTACT",
        details: `Deleted contact "${existing.name}"`,
        tenantId: ctx.tenantId,
        userId: ctx.userId,
      },
    });
    return NextResponse.json({ success: true });
  },
  { minRole: "admin" },
);
