import { NextResponse } from "next/server";
import { withAuth } from "@/lib/protected-route";
import { db } from "@/lib/db";
import {
  taskCreateSchema,
  taskUpdateSchema,
  paginationSchema,
  parseBody,
} from "@/lib/validation";

function pageParams(req: Request) {
  const sp = Object.fromEntries(new URL(req.url).searchParams);
  const parsed = paginationSchema.safeParse(sp);
  return parsed.success ? parsed.data : { page: 1, limit: 50, q: undefined };
}

export const GET = withAuth(async (req, ctx) => {
  const { page, limit, q } = pageParams(req);
  const statusParam = new URL(req.url).searchParams.get("status");
  const status: "PENDING" | "IN_PROGRESS" | "COMPLETED" | undefined =
    statusParam === "PENDING" || statusParam === "IN_PROGRESS" || statusParam === "COMPLETED"
      ? statusParam
      : undefined;
  const where = {
    tenantId: ctx.tenantId,
    ...(q ? { title: { contains: q, mode: "insensitive" as const } } : {}),
    ...(status ? { status } : {}),
  };
  const [tasks, total] = await Promise.all([
    db.task.findMany({
      where,
      include: { contact: { select: { id: true, name: true } } },
      orderBy: [{ status: "asc" }, { dueDate: "asc" }],
      skip: (page - 1) * limit,
      take: limit,
    }),
    db.task.count({ where }),
  ]);
  return NextResponse.json(tasks, {
    headers: {
      "X-Total-Count": String(total),
      "X-Page": String(page),
      "X-Limit": String(limit),
    },
  });
});

export const POST = withAuth(async (req, ctx) => {
  const parsed = parseBody(taskCreateSchema, await req.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.issues }, { status: 400 });
  }
  const { title, description, dueDate, contactId } = parsed.data;

  if (contactId) {
    const contact = await db.contact.findFirst({
      where: { id: contactId, tenantId: ctx.tenantId },
    });
    if (!contact) {
      return NextResponse.json({ error: "Contact not found" }, { status: 404 });
    }
  }

  const task = await db.task.create({
    data: {
      title,
      description: description || null,
      dueDate: dueDate ? new Date(dueDate) : null,
      contactId: contactId || null,
      tenantId: ctx.tenantId,
      userId: ctx.userId,
    },
  });
  await db.auditLog.create({
    data: {
      action: "CREATE_TASK",
      details: `Created task "${title}"`,
      tenantId: ctx.tenantId,
      userId: ctx.userId,
    },
  });
  return NextResponse.json(task, { status: 201 });
});

export const PATCH = withAuth(async (req, ctx) => {
  const parsed = parseBody(taskUpdateSchema, await req.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.issues }, { status: 400 });
  }
  const { id, ...data } = parsed.data;
  const existing = await db.task.findFirst({
    where: { id, tenantId: ctx.tenantId },
  });
  if (!existing) {
    return NextResponse.json({ error: "Task not found" }, { status: 404 });
  }
  const task = await db.task.update({
    where: { id },
    data: {
      ...data,
      ...(data.dueDate !== undefined
        ? { dueDate: data.dueDate ? new Date(data.dueDate) : null }
        : {}),
    },
  });
  await db.auditLog.create({
    data: {
      action: "UPDATE_TASK",
      details: `Updated task "${task.title}"${data.status ? ` → ${data.status}` : ""}`,
      tenantId: ctx.tenantId,
      userId: ctx.userId,
    },
  });
  return NextResponse.json(task);
});

export const DELETE = withAuth(async (req, ctx) => {
  const id = new URL(req.url).searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "id query parameter is required" }, { status: 400 });
  }
  const existing = await db.task.findFirst({
    where: { id, tenantId: ctx.tenantId },
  });
  if (!existing) {
    return NextResponse.json({ error: "Task not found" }, { status: 404 });
  }
  await db.task.delete({ where: { id } });
  return NextResponse.json({ success: true });
});
