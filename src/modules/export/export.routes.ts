import { Router } from "express";
import { Role } from "../../generated/prisma/client.js";
import { requireAuth, requireRole } from "../../middleware/auth.js";
import { prisma } from "../../lib/prisma.js";
import { HttpError } from "../../lib/http-error.js";
import { writeAudit } from "../../lib/audit.js";
import { buildWorkbook, fmtDate, sendWorkbook } from "../../lib/xlsx.js";
import { publicUrl } from "../../lib/asset-tag.js";
import { z } from "zod";
import { listMachinesQuery } from "../machines/machines.schema.js";
import { listMachines } from "../machines/machines.service.js";
import { listEmployeesQuery } from "../employees/employees.schema.js";
import { listEmployees } from "../employees/employees.service.js";
import { auditLogQuery } from "../audit-logs/audit-logs.schema.js";
import { auditInclude, buildWhere } from "../audit-logs/audit-logs.service.js";

const MAX_AUDIT_ROWS = 20_000;

export const exportRoutes = Router();
exportRoutes.use(requireAuth);

/** Perangkat + komponen aktif + riwayat komponen (filter sama seperti list) */
exportRoutes.get("/machines", async (req, res) => {
  const q = listMachinesQuery.parse(req.query);
  const machines = await listMachines(q);
  const ids = machines.map((m) => m.id);

  const components = await prisma.component.findMany({
    where: { machineId: { in: ids } },
    include: { machine: { select: { hostname: true } } },
    orderBy: [
      { machine: { hostname: "asc" } },
      { type: "asc" },
      { firstSeenAt: "desc" },
    ],
  });

  const wb = buildWorkbook([
    {
      name: "Perangkat",
      columns: [
        { header: "No", key: "no", width: 6 },
        { header: "Nama", key: "hostname", width: 22 },
        { header: "Jenis", key: "type", width: 10 },
        { header: "Sumber", key: "source", width: 10 },
        { header: "Status", key: "status", width: 10 },
        { header: "IP", key: "ip", width: 16 },
        { header: "Pemakai", key: "user", width: 26 },
        { header: "Email", key: "email", width: 30 },
        { header: "Bersama", key: "shared", width: 18 },
        { header: "CPU", key: "cpu", width: 28 },
        { header: "RAM", key: "ram", width: 10 },
        { header: "GPU", key: "gpu", width: 28 },
        { header: "OS", key: "os", width: 24 },
        { header: "Merk", key: "brand", width: 14 },
        { header: "Model", key: "model", width: 18 },
        { header: "Lokasi", key: "location", width: 18 },
        { header: "Terakhir Terlihat", key: "lastSeen", width: 20 },
      ],
      rows: machines.map((m, i) => ({
        no: i + 1,
        hostname: m.hostname,
        type: m.type,
        source: m.source,
        status: m.source === "EXPORT" ? "STANDALONE" : m.status,
        ip: m.ipAddress ?? "",
        user: m.employee?.name ?? "",
        email: m.employee?.email ?? "",
        shared: m.isShared ? (m.sharedLabel ?? "Ya") : "",
        cpu: m.specs.cpu ?? "",
        ram: m.specs.ram ?? "",
        gpu: m.specs.gpu ?? "",
        os: m.os ?? "",
        brand: m.brand ?? "",
        model: m.model ?? "",
        location: m.location ?? "",
        lastSeen: fmtDate(m.source === "EXPORT" ? m.exportedAt : m.lastSeenAt),
      })),
    },
    {
      name: "Komponen",
      columns: [
        { header: "Perangkat", key: "hostname", width: 22 },
        { header: "Tipe", key: "type", width: 12 },
        { header: "Merk", key: "manufacturer", width: 16 },
        { header: "Model", key: "model", width: 32 },
        { header: "Kapasitas", key: "capacity", width: 12 },
        { header: "Slot", key: "slot", width: 12 },
        { header: "Serial", key: "serial", width: 22 },
        { header: "Sumber", key: "source", width: 10 },
        { header: "Status", key: "state", width: 10 },
        { header: "Terpasang", key: "first", width: 20 },
        { header: "Dilepas", key: "removed", width: 20 },
        { header: "Catatan", key: "notes", width: 30 },
      ],
      rows: components.map((c) => ({
        hostname: c.machine.hostname,
        type: c.type,
        manufacturer: c.manufacturer ?? "",
        model: c.model,
        capacity: c.capacity ?? "",
        slot: c.slot ?? "",
        serial: c.serialNumber ?? "",
        source: c.source,
        state: c.removedAt ? "Riwayat" : "Aktif",
        first: fmtDate(c.firstSeenAt),
        removed: fmtDate(c.removedAt),
        notes: c.notes ?? "",
      })),
    },
  ]);

  await writeAudit(req, {
    action: "export.machines",
    entityType: "export",
    metadata: { rows: machines.length },
  });
  await sendWorkbook(res, wb, "inventory-perangkat");
});

exportRoutes.get("/employees", async (req, res) => {
  const q = listEmployeesQuery.parse(req.query);
  const employees = await listEmployees(q);

  const wb = buildWorkbook([
    {
      name: "Karyawan",
      columns: [
        { header: "No", key: "no", width: 6 },
        { header: "Nama", key: "name", width: 28 },
        { header: "Email", key: "email", width: 32 },
        { header: "Group", key: "group", width: 8 },
        { header: "Position", key: "position", width: 20 },
        { header: "Level", key: "level", width: 18 },
        { header: "Dept", key: "depts", width: 34 },
        { header: "Tanggal Join", key: "join", width: 14 },
        { header: "Perangkat", key: "machine", width: 20 },
        { header: "IP", key: "ip", width: 16 },
        { header: "Status", key: "active", width: 10 },
      ],
      rows: employees.map((e, i) => ({
        no: i + 1,
        name: e.name,
        email: e.email ?? "",
        group: e.group?.name ?? "",
        position: e.position?.name ?? "",
        level: e.level?.name ?? "",
        depts: e.departments.map((d) => d.name).join(", "),
        join: fmtDate(e.joinDate, false),
        machine: e.assignments[0]?.machine.hostname ?? "",
        ip: e.assignments[0]?.machine.ipAddress ?? "",
        active: e.isActive ? "Aktif" : "Nonaktif",
      })),
    },
  ]);

  await writeAudit(req, {
    action: "export.employees",
    entityType: "export",
    metadata: { rows: employees.length },
  });
  await sendWorkbook(res, wb, "inventory-karyawan");
});

exportRoutes.get(
  "/audit-logs",
  requireRole(Role.SUPERADMIN, Role.ADMIN),
  async (req, res) => {
    const { page: _p, limit: _l, ...q } = auditLogQuery.parse(req.query);
    const where = buildWhere(q);

    const total = await prisma.auditLog.count({ where });
    if (total > MAX_AUDIT_ROWS) {
      throw HttpError.badRequest(
        `Terlalu banyak data (${total}). Persempit rentang tanggal, maks ${MAX_AUDIT_ROWS} baris`,
      );
    }
    const logs = await prisma.auditLog.findMany({
      where,
      include: auditInclude,
      orderBy: { createdAt: "desc" },
    });

    const wb = buildWorkbook([
      {
        name: "Audit Log",
        columns: [
          { header: "Waktu", key: "time", width: 20 },
          { header: "User", key: "user", width: 24 },
          { header: "Email", key: "email", width: 30 },
          { header: "Action", key: "action", width: 22 },
          { header: "Jenis Data", key: "entityType", width: 14 },
          { header: "ID Data", key: "entityId", width: 38 },
          { header: "Detail", key: "metadata", width: 60 },
          { header: "IP", key: "ip", width: 16 },
        ],
        rows: logs.map((l) => ({
          time: fmtDate(l.createdAt),
          user:
            l.actor?.name ??
            (l.action.startsWith("agent.") || l.action === "component.changed"
              ? "Agent"
              : "Sistem"),
          email: l.actor?.email ?? "",
          action: l.action,
          entityType: l.entityType,
          entityId: l.entityId ?? "",
          metadata: l.metadata ? JSON.stringify(l.metadata) : "",
          ip: l.ipAddress ?? "",
        })),
      },
    ]);

    await writeAudit(req, {
      action: "export.audit-logs",
      entityType: "export",
      metadata: { rows: logs.length },
    });
    await sendWorkbook(res, wb, "inventory-audit-log");
  },
);

/**
 * Data stiker untuk aplikasi NIIMBOT (Import Excel -> kolom QR = URL).
 * ?ids=uuid1,uuid2 (kosong = semua perangkat)
 */
const labelsQuery = z.object({
  ids: z
    .string()
    .optional()
    .transform((v) =>
      v
        ? v
            .split(",")
            .map((x) => x.trim())
            .filter(Boolean)
        : [],
    ),
});

exportRoutes.get("/labels", async (req, res) => {
  const { ids } = labelsQuery.parse(req.query);
  const machines = await prisma.machine.findMany({
    where: {
      publicToken: { not: null },
      ...(ids.length > 0 && { id: { in: ids } }),
    },
    select: {
      assetTag: true,
      hostname: true,
      type: true,
      location: true,
      publicToken: true,
      assignments: {
        where: { endedAt: null },
        take: 1,
        select: { employee: { select: { name: true } } },
      },
    },
    orderBy: { assetTag: "asc" },
  });

  const wb = buildWorkbook([
    {
      name: "Label",
      columns: [
        { header: "AssetTag", key: "tag", width: 14 },
        { header: "Nama", key: "name", width: 20 },
        { header: "Jenis", key: "type", width: 10 },
        { header: "Pemakai", key: "user", width: 24 },
        { header: "Lokasi", key: "location", width: 18 },
        { header: "URL", key: "url", width: 48 },
      ],
      rows: machines.map((m) => ({
        tag: m.assetTag ?? "",
        name: m.hostname,
        type: m.type,
        user: m.assignments[0]?.employee.name ?? "",
        location: m.location ?? "",
        url: publicUrl(m.publicToken!),
      })),
    },
  ]);

  await writeAudit(req, {
    action: "export.labels",
    entityType: "export",
    metadata: { rows: machines.length },
  });
  await sendWorkbook(res, wb, "label-aset");
});
