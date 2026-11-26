import type { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../lib/prisma.js";
import type { AuditLogQuery } from "./audit-logs.schema.js";

export function buildWhere(
  q: Omit<AuditLogQuery, "page" | "limit">,
): Prisma.AuditLogWhereInput {
  return {
    actorId: q.actorId,
    entityType: q.entityType,
    entityId: q.entityId,
    ...(q.action && { action: { startsWith: q.action } }),
    ...((q.from || q.to) && {
      createdAt: {
        ...(q.from && { gte: new Date(`${q.from}T00:00:00+07:00`) }),
        ...(q.to && { lte: new Date(`${q.to}T23:59:59.999+07:00`) }),
      },
    }),
  };
}

export const auditInclude = {
  actor: { select: { id: true, name: true, email: true } },
} as const;

export async function listAuditLogs(q: AuditLogQuery) {
  const where = buildWhere(q);
  const [items, total] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      include: auditInclude,
      orderBy: { createdAt: "desc" },
      skip: (q.page - 1) * q.limit,
      take: q.limit,
    }),
    prisma.auditLog.count({ where }),
  ]);
  return {
    items,
    pagination: {
      page: q.page,
      limit: q.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / q.limit)),
    },
  };
}

/** Daftar action yang pernah tercatat, untuk dropdown filter */
export async function listActions() {
  const rows = await prisma.auditLog.findMany({
    distinct: ["action"],
    select: { action: true },
    orderBy: { action: "asc" },
  });
  return rows.map((r) => r.action);
}
