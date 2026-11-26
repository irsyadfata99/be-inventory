import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { ComponentType, MachineSource } from "../../generated/prisma/client.js";
import { prisma } from "../../lib/prisma.js";
import { HttpError } from "../../lib/http-error.js";

/**
 * Endpoint TANPA login untuk halaman scan QR stiker.
 * Hanya info ringkas: tanpa IP, MAC, serial, email, riwayat.
 */
export const publicRoutes = Router();

publicRoutes.use(
  rateLimit({
    windowMs: 60_000,
    limit: 30,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: "Terlalu banyak permintaan, coba lagi sebentar" },
  }),
);

const tokenParam = z.object({
  token: z.string().regex(/^[A-Za-z0-9]{6,32}$/, "Link tidak valid"),
});

publicRoutes.get("/assets/:token", async (req, res) => {
  const { token } = tokenParam.parse(req.params);

  const m = await prisma.machine.findUnique({
    where: { publicToken: token },
    select: {
      id: true,
      assetTag: true,
      hostname: true,
      type: true,
      source: true,
      status: true,
      lastSeenAt: true,
      brand: true,
      model: true,
      location: true,
      os: true,
      isShared: true,
      sharedLabel: true,
      components: {
        where: {
          removedAt: null,
          type: {
            in: [
              ComponentType.CPU,
              ComponentType.RAM,
              ComponentType.GPU,
              ComponentType.STORAGE,
            ],
          },
        },
        select: { type: true, model: true, capacity: true },
      },
      assignments: {
        where: { endedAt: null },
        take: 1,
        select: {
          startedAt: true,
          employee: {
            select: {
              name: true,
              position: { select: { name: true } },
              departments: { select: { name: true }, orderBy: { name: "asc" } },
            },
          },
        },
      },
    },
  });
  if (!m) throw HttpError.notFound("Aset tidak ditemukan");

  const by = (t: ComponentType) => m.components.filter((c) => c.type === t);
  const ramGb = by(ComponentType.RAM).reduce(
    (sum, c) => sum + (parseFloat(c.capacity ?? "") || 0),
    0,
  );
  const a = m.assignments[0];

  res.set("Cache-Control", "no-store");
  res.json({
    asset: {
      id: m.id, // dipakai frontend untuk tombol "detail lengkap" (butuh login)
      assetTag: m.assetTag,
      name: m.hostname,
      type: m.type,
      brand: m.brand,
      model: m.model,
      location: m.location,
      os: m.os,
      status: m.source === MachineSource.EXPORT ? "STANDALONE" : m.status,
      lastSeenAt: m.source === MachineSource.EXPORT ? null : m.lastSeenAt,
      specs: {
        cpu:
          by(ComponentType.CPU)
            .map((c) => c.model)
            .join(", ") || null,
        ram: ramGb ? `${Math.round(ramGb)} GB` : null,
        gpu:
          by(ComponentType.GPU)
            .map((c) => c.model)
            .join(", ") || null,
        storage:
          by(ComponentType.STORAGE)
            .map((c) => c.capacity ?? c.model)
            .join(" + ") || null,
      },
      shared: m.isShared ? (m.sharedLabel ?? true) : false,
      user: a
        ? {
            name: a.employee.name,
            position: a.employee.position?.name ?? null,
            departments: a.employee.departments.map((d) => d.name),
            since: a.startedAt,
          }
        : null,
    },
  });
});
