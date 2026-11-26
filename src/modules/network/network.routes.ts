import { Router } from "express";
import { z } from "zod";
import { DeviceType, Role } from "../../generated/prisma/client.js";
import { requireAuth, requireRole } from "../../middleware/auth.js";
import { prisma } from "../../lib/prisma.js";
import { HttpError } from "../../lib/http-error.js";
import { writeAudit } from "../../lib/audit.js";
import { runMikrotikSync } from "../../jobs/mikrotik-sync.js";
import { createMachine } from "../machines/machines.service.js";

const listQuery = z.object({
  unmatched: z.stringbool().optional(), // true = belum terhubung ke perangkat
  includeIgnored: z.stringbool().default(false),
  includeRandom: z.stringbool().default(false), // MAC acak (HP pribadi)
});
const idParam = z.object({ id: z.uuid("ID tidak valid") });
const ignoreBody = z.object({ ignored: z.boolean() });
const text = (max: number) => z.string().trim().max(max).nullable().optional();
const registerBody = z.object({
  type: z.enum(DeviceType),
  hostname: z.string().trim().min(1).max(100).optional(), // default: hostname dari DHCP
  brand: text(100),
  model: text(100),
  location: text(100),
  notes: text(2000),
});

export const networkRoutes = Router();
const canWrite = requireRole(Role.SUPERADMIN, Role.ADMIN, Role.IT_SUPPORT);

networkRoutes.use(requireAuth);

/** Perangkat yang terlihat di MikroTik */
networkRoutes.get("/", async (req, res) => {
  const q = listQuery.parse(req.query);
  const devices = await prisma.networkDevice.findMany({
    where: {
      ...(q.unmatched === true && { machineId: null }),
      ...(q.unmatched === false && { machineId: { not: null } }),
      ...(!q.includeIgnored && { ignored: false }),
      ...(!q.includeRandom && { isRandomMac: false }),
    },
    include: { machine: { select: { id: true, hostname: true, type: true } } },
    orderBy: [
      { hostname: { sort: "asc", nulls: "last" } },
      { ipAddress: "asc" },
    ],
  });
  res.json({ devices });
});

/** Sembunyikan perangkat yang tidak perlu didata (HP pribadi, tamu, dll.) */
networkRoutes.patch("/:id", canWrite, async (req, res) => {
  const { id } = idParam.parse(req.params);
  const { ignored } = ignoreBody.parse(req.body);
  const exists = await prisma.networkDevice.count({ where: { id } });
  if (!exists) throw HttpError.notFound("Perangkat tidak ditemukan");

  const device = await prisma.networkDevice.update({
    where: { id },
    data: { ignored },
  });
  await writeAudit(req, {
    action: ignored ? "network.ignore" : "network.unignore",
    entityType: "network_device",
    entityId: id,
    metadata: {
      mac: device.macAddress,
      ip: device.ipAddress,
      hostname: device.hostname,
    },
  });
  res.json({ device });
});

/** Daftarkan perangkat dari jaringan sebagai perangkat manual (NAS, switch, server, dll.) */
networkRoutes.post("/:id/register", canWrite, async (req, res) => {
  const { id } = idParam.parse(req.params);
  const body = registerBody.parse(req.body);

  const device = await prisma.networkDevice.findUnique({ where: { id } });
  if (!device) throw HttpError.notFound("Perangkat tidak ditemukan");
  if (device.machineId)
    throw HttpError.conflict("Perangkat ini sudah terdaftar");

  const machine = await createMachine({
    hostname: body.hostname ?? device.hostname ?? device.macAddress,
    type: body.type,
    ipAddress: device.ipAddress,
    macAddresses: [device.macAddress],
    brand: body.brand,
    model: body.model,
    location: body.location,
    notes: body.notes,
    isShared: false,
  });
  await prisma.networkDevice.update({
    where: { id },
    data: { machineId: machine.id, ignored: false },
  });

  await writeAudit(req, {
    action: "machine.create",
    entityType: "machine",
    entityId: machine.id,
    metadata: {
      hostname: machine.hostname,
      type: machine.type,
      from: "network",
      mac: device.macAddress,
    },
  });
  res.status(201).json({ machine });
});

/** Jalankan sync MikroTik sekarang (tanpa menunggu jadwal) */
networkRoutes.post("/sync", canWrite, async (_req, res) => {
  try {
    res.json(await runMikrotikSync());
  } catch (err) {
    throw new HttpError(
      502,
      `Gagal terhubung ke MikroTik: ${(err as Error).message}`,
    );
  }
});
