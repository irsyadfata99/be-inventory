import { Router } from "express";
import {
  DeviceType,
  MachineSource,
  MachineStatus,
} from "../../generated/prisma/client.js";
import { requireAuth } from "../../middleware/auth.js";
import { prisma } from "../../lib/prisma.js";

export const dashboardRoutes = Router();

dashboardRoutes.use(requireAuth);

/** Ringkasan untuk halaman pertama setelah login (sama untuk semua role) */
dashboardRoutes.get("/", async (_req, res) => {
  const [
    byType,
    byStatus,
    bySource,
    shared,
    unmatched,
    employeesActive,
    employeesWithDevice,
    recentChanges,
  ] = await Promise.all([
    prisma.machine.groupBy({ by: ["type"], _count: { _all: true } }),
    // Status hanya berarti untuk perangkat yang terpantau (agent & manual)
    prisma.machine.groupBy({
      by: ["status"],
      where: { source: { not: MachineSource.EXPORT } },
      _count: { _all: true },
    }),
    prisma.machine.groupBy({ by: ["source"], _count: { _all: true } }),
    prisma.machine.count({ where: { isShared: true } }),
    prisma.networkDevice.count({
      where: { machineId: null, ignored: false, isRandomMac: false },
    }),
    prisma.employee.count({ where: { isActive: true } }),
    prisma.employee.count({
      where: { isActive: true, assignments: { some: { endedAt: null } } },
    }),
    prisma.auditLog.findMany({
      where: {
        action: {
          in: ["component.changed", "component.add", "component.remove"],
        },
      },
      orderBy: { createdAt: "desc" },
      take: 10,
      select: {
        id: true,
        action: true,
        entityId: true,
        metadata: true,
        createdAt: true,
      },
    }),
  ]);

  const zero = <K extends string>(keys: K[]) =>
    Object.fromEntries(keys.map((k) => [k, 0])) as Record<K, number>;

  const types = zero(Object.values(DeviceType));
  for (const r of byType) types[r.type] = r._count._all;

  const statuses = zero(Object.values(MachineStatus));
  for (const r of byStatus) statuses[r.status] = r._count._all;

  const sources = zero(Object.values(MachineSource));
  for (const r of bySource) sources[r.source] = r._count._all;

  res.json({
    devices: {
      total: Object.values(types).reduce((a, b) => a + b, 0),
      byType: types,
      byStatus: statuses, // tanpa PC standalone (EXPORT)
      bySource: sources,
      standalone: sources.EXPORT,
      shared,
    },
    network: { unmatched },
    employees: {
      active: employeesActive,
      withDevice: employeesWithDevice,
      withoutDevice: employeesActive - employeesWithDevice,
    },
    recentComponentChanges: recentChanges,
  });
});
