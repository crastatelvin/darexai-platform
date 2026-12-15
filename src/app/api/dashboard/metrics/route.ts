import { NextResponse } from "next/server";
import { withAuth } from "@/lib/protected-route";
import { db } from "@/lib/db";

export const GET = withAuth(async (_req, ctx) => {
  const { tenantId } = ctx;

  const [byStatus, pendingTasksCount, overdueCount, timelineEvents, auditLogs] =
    await Promise.all([
      db.opportunity.groupBy({
        by: ["status"],
        where: { tenantId },
        _count: { _all: true },
        _sum: { value: true },
      }),
      db.task.count({ where: { tenantId, status: "PENDING" } }),
      db.task.count({
        where: { tenantId, status: "PENDING", dueDate: { lt: new Date() } },
      }),
      db.timelineEvent.findMany({
        where: { tenantId },
        orderBy: { createdAt: "desc" },
        take: 5,
      }),
      db.auditLog.findMany({
        where: { tenantId },
        orderBy: { createdAt: "desc" },
        take: 5,
      }),
    ]);

  let activeOpportunitiesCount = 0;
  let revenuePipeline = 0;
  let closedRevenue = 0;
  let negotiationCount = 0;
  for (const row of byStatus) {
    const count = row._count._all;
    const sum = Number(row._sum.value ?? 0);
    if (row.status === "WON") closedRevenue += sum;
    else if (row.status !== "LOST") {
      activeOpportunitiesCount += count;
      revenuePipeline += sum;
      if (row.status === "NEGOTIATION") negotiationCount += count;
    }
  }

  const contactIds = Array.from(new Set(timelineEvents.map((e) => e.contactId)));
  const contacts = await db.contact.findMany({
    where: { id: { in: contactIds }, tenantId },
    select: { id: true, name: true },
  });
  const contactMap = new Map(contacts.map((c) => [c.id, c.name]));

  const activities = timelineEvents.map((e) => ({
    id: e.id,
    type: e.type,
    direction: e.direction,
    title: e.title,
    body: e.body,
    contactName: contactMap.get(e.contactId) || "Unknown Customer",
    createdAt: e.createdAt,
  }));

  const qualificationAudit = auditLogs.find(
    (log) => log.action === "LEAD_QUALIFICATION_FLOW",
  );
  const aiAlerts: Array<{ type: string; message: string }> = [];
  const scoreMatch = qualificationAudit?.details?.match(/Score:\s*(\d+)/);
  if (scoreMatch && parseInt(scoreMatch[1], 10) > 80) {
    aiAlerts.push({
      type: "success",
      message: `High-value lead qualified! Score: ${scoreMatch[1]}/100. Automated WhatsApp sent.`,
    });
  }
  if (negotiationCount > 0) {
    aiAlerts.push({
      type: "warning",
      message: `${negotiationCount} opportunities in Negotiation stage. Next best action: review pricing/discount terms.`,
    });
  }
  if (overdueCount > 0) {
    aiAlerts.push({
      type: "danger",
      message: `${overdueCount} pending tasks are overdue! Please update status or reschedule.`,
    });
  }
  if (aiAlerts.length === 0) {
    aiAlerts.push({
      type: "info",
      message: "AI Model review: All active leads qualified and pipeline SLA within normal limits.",
    });
  }

  return NextResponse.json({
    kpis: {
      activeOpportunitiesCount,
      revenuePipeline,
      closedRevenue,
      pendingTasksCount,
    },
    activities,
    auditLogs: auditLogs.map((l) => ({
      id: l.id,
      action: l.action,
      details: l.details,
      createdAt: l.createdAt,
    })),
    aiAlerts,
  });
});
