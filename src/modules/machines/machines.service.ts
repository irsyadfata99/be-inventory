import { ComponentType, DeviceType, MachineSource, MachineStatus } from "../../generated/prisma/client.js";
import { prisma } from "../../lib/prisma.js";
import { HttpError } from "../../lib/http-error.js";
import { normalizeMac } from "../../lib/token.js";
import { ensureAssetIdentity, newPublicToken } from "../../lib/asset-tag.js";
import { decryptSecret, encryptSecret } from "../../lib/secret-box.js";
import { mikrotik } from "../../lib/mikrotik.js";
import { env } from "../../config/env.js";
import { logger } from "../../lib/logger.js";

/** Field yang tidak boleh keluar lewat API */
const hidden = { agentTokenHash: true, avicaPassword: true } as const;
import {
  MANUAL_ONLY_KEYS,
  type CreateMachineInput,
  type ListMachinesQuery,
  type UpdateMachineInput,
} from "./machines.schema.js";

/** Hanya PC & laptop yang bisa ditugaskan ke karyawan */
const ASSIGNABLE: DeviceType[] = [DeviceType.PC, DeviceType.LAPTOP];

const employeeRef = { select: { id: true, name: true, email: true } } as const;

/** Data untuk tabel utama (ala Deadline Monitor) */
export async function listMachines(q: ListMachinesQuery) {
  const machines = await prisma.machine.findMany({
    where: {
      status: q.status,
      type: q.type,
      source: q.source,
      isShared: q.isShared,
      ...(q.search && {
        OR: [
          { hostname: { contains: q.search, mode: "insensitive" } },
          { ipAddress: { contains: q.search } },
          { loggedInUser: { contains: q.search, mode: "insensitive" } },
          { sharedLabel: { contains: q.search, mode: "insensitive" } },
          { assetTag: { contains: q.search, mode: "insensitive" } },
          { assignments: { some: { endedAt: null, employee: { name: { contains: q.search, mode: "insensitive" } } } } },
        ],
      }),
    },
    select: {
      id: true,
      hostname: true,
      assetTag: true,
      publicToken: true,
      avicaId: true,
      avicaPassword: true,
      type: true,
      source: true,
      brand: true,
      model: true,
      location: true,
      ipAddress: true,
      status: true,
      lastSeenAt: true,
      exportedAt: true,
      loggedInUser: true,
      os: true,
      agentVersion: true,
      isShared: true,
      sharedLabel: true,
      assignments: { where: { endedAt: null }, select: { employee: employeeRef }, take: 1 },
      metrics: {
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { cpuPercent: true, ramPercent: true, gpuPercent: true, createdAt: true },
      },
      components: {
        where: { removedAt: null, type: { in: [ComponentType.CPU, ComponentType.RAM, ComponentType.GPU] } },
        select: { type: true, model: true, capacity: true },
      },
    },
    orderBy: { hostname: "asc" },
  });

  return machines.map(({ assignments, metrics, components, avicaPassword, ...m }) => ({
    ...m,
    hasAvicaPassword: !!avicaPassword,
    employee: assignments[0]?.employee ?? null,
    metric: metrics[0] ?? null,
    specs: summarizeSpecs(components),
  }));
}

export async function getMachine(id: string) {
  const machine = await prisma.machine.findUnique({
    where: { id },
    omit: { agentTokenHash: true },
    include: {
      interfaces: { orderBy: { macAddress: "asc" } },
      components: { where: { removedAt: null }, orderBy: [{ type: "asc" }, { slot: "asc" }] },
      assignments: {
        orderBy: { startedAt: "desc" },
        include: { employee: employeeRef, assignedBy: { select: { id: true, name: true } } },
      },
      networkDevices: { orderBy: { lastSeenAt: "desc" } },
    },
  });
  if (!machine) throw HttpError.notFound("Komputer tidak ditemukan");
  const { avicaPassword, ...rest } = machine;
  return { ...rest, hasAvicaPassword: !!avicaPassword };
}

export async function getMetrics(id: string, hours: number) {
  await assertExists(id);
  return prisma.machineMetric.findMany({
    where: { machineId: id, createdAt: { gte: new Date(Date.now() - hours * 3600_000) } },
    select: { cpuPercent: true, ramPercent: true, gpuPercent: true, createdAt: true },
    orderBy: { createdAt: "asc" },
  });
}

export async function createMachine(input: CreateMachineInput) {
  const { macAddresses, ...data } = input;
  const macs = [...new Set(macAddresses.map(normalizeMac))];
  await assertMacsFree(macs);

  if (input.assetTag) await assertAssetTagFree(input.assetTag);

  const created = await prisma.machine.create({
    data: {
      ...data,
      source: MachineSource.MANUAL,
      status: MachineStatus.OFFLINE,
      interfaces: { create: macs.map((macAddress) => ({ macAddress })) },
    },
    select: { id: true },
  });
  await ensureAssetIdentity(prisma, created.id);
  return prisma.machine.findUniqueOrThrow({ where: { id: created.id }, omit: hidden });
}

/** Buat token publik baru (kalau stiker lama hilang / link tersebar) */
export async function regeneratePublicToken(id: string) {
  await assertExists(id);
  return prisma.machine.update({
    where: { id },
    data: { publicToken: newPublicToken() },
    select: { id: true, hostname: true, assetTag: true, publicToken: true },
  });
}

export async function updateMachine(id: string, input: UpdateMachineInput) {
  const machine = await prisma.machine.findUnique({
    where: { id },
    select: { id: true, source: true, type: true, sharedLabel: true },
  });
  if (!machine) throw HttpError.notFound("Komputer tidak ditemukan");

  const touchesIdentity = MANUAL_ONLY_KEYS.some((k) => k in input);
  if (touchesIdentity && machine.source !== MachineSource.MANUAL) {
    throw HttpError.badRequest("Nama, jenis, IP, OS dan MAC perangkat ini diatur oleh agent");
  }
  if (input.isShared === true && !(input.sharedLabel ?? machine.sharedLabel)) {
    throw HttpError.badRequest("Komputer bersama wajib punya label");
  }

  const { macAddresses, avicaPassword, ...rest } = input;
  const data = {
    ...rest,
    // Password Avica disimpan terenkripsi; "" atau null = hapus
    ...(avicaPassword !== undefined && { avicaPassword: avicaPassword ? encryptSecret(avicaPassword) : null }),
  };
  const macs = macAddresses ? [...new Set(macAddresses.map(normalizeMac))] : undefined;
  if (macs) await assertMacsFree(macs, id);
  if (input.assetTag) await assertAssetTagFree(input.assetTag, id);

  const newType = input.type ?? machine.type;
  const endAssignment = input.isShared === true || !ASSIGNABLE.includes(newType);

  return prisma.$transaction(async (tx) => {
    // Jadi komputer bersama / bukan PC-laptop -> akhiri penugasan karyawan
    if (endAssignment) {
      await tx.machineAssignment.updateMany({
        where: { machineId: id, endedAt: null },
        data: { endedAt: new Date() },
      });
    }
    if (macs) {
      await tx.networkInterface.deleteMany({ where: { machineId: id, macAddress: { notIn: macs } } });
      for (const macAddress of macs) {
        await tx.networkInterface.upsert({
          where: { macAddress },
          create: { machineId: id, macAddress },
          update: {},
        });
      }
      await tx.networkDevice.updateMany({ where: { macAddress: { in: macs } }, data: { machineId: id } });
    }
    return tx.machine.update({ where: { id }, data, omit: hidden });
  });
}

/** Buka password Avica (dicatat di audit log oleh controller) */
export async function revealAvicaPassword(id: string) {
  const m = await prisma.machine.findUnique({
    where: { id },
    select: { id: true, hostname: true, avicaId: true, avicaPassword: true },
  });
  if (!m) throw HttpError.notFound("Komputer tidak ditemukan");
  if (!m.avicaPassword) throw HttpError.notFound("Password Avica belum diisi");
  try {
    return { hostname: m.hostname, avicaId: m.avicaId, password: decryptSecret(m.avicaPassword) };
  } catch {
    throw new HttpError(500, "Password tidak bisa dibuka (REMOTE_SECRET_KEY berubah?)");
  }
}

// ---------------- Wake-on-LAN ----------------

function assertWolEnabled() {
  if (!env.MIKROTIK_ENABLED || !env.MIKROTIK_WOL_INTERFACE) {
    throw HttpError.badRequest("Wake-on-LAN belum diaktifkan (MIKROTIK_WOL_INTERFACE kosong)");
  }
}

/** Kirim magic packet ke semua MAC milik perangkat */
async function sendWol(macs: string[]) {
  for (const mac of macs) await mikrotik.wol(mac, env.MIKROTIK_WOL_INTERFACE);
}

export async function wakeMachine(id: string) {
  assertWolEnabled();
  const m = await prisma.machine.findUnique({
    where: { id },
    select: { id: true, hostname: true, source: true, interfaces: { select: { macAddress: true } } },
  });
  if (!m) throw HttpError.notFound("Komputer tidak ditemukan");
  if (m.source === MachineSource.EXPORT) throw HttpError.badRequest("PC tanpa jaringan tidak bisa dinyalakan dari jauh");
  if (!m.interfaces.length) throw HttpError.badRequest("Perangkat ini belum punya MAC address");
  try {
    await sendWol(m.interfaces.map((i) => i.macAddress));
  } catch (err) {
    throw new HttpError(502, `MikroTik menolak perintah WOL: ${(err as Error).message}`);
  }
  return { hostname: m.hostname, macs: m.interfaces.length };
}

/** Nyalakan semua PC/server yang sedang OFFLINE (mis. setelah listrik padam) */
export async function wakeAllOffline() {
  assertWolEnabled();
  const machines = await prisma.machine.findMany({
    where: {
      status: MachineStatus.OFFLINE,
      source: { not: MachineSource.EXPORT },
      type: { in: [DeviceType.PC, DeviceType.SERVER] },
    },
    select: { id: true, hostname: true, interfaces: { select: { macAddress: true } } },
  });

  const woken: string[] = [];
  const failed: string[] = [];
  for (const m of machines) {
    if (!m.interfaces.length) continue;
    try {
      await sendWol(m.interfaces.map((i) => i.macAddress));
      woken.push(m.hostname);
    } catch (err) {
      logger.warn({ err, hostname: m.hostname }, "WOL gagal");
      failed.push(m.hostname);
    }
  }
  return { woken, failed };
}

/** Tugaskan komputer ke karyawan. 1 karyawan = 1 komputer aktif. */
export async function assignMachine(id: string, employeeId: string, actorId: string) {
  const [machine, employee] = await Promise.all([
    prisma.machine.findUnique({ where: { id }, select: { id: true, hostname: true, isShared: true, type: true } }),
    prisma.employee.findUnique({
      where: { id: employeeId },
      select: {
        id: true,
        name: true,
        isActive: true,
        assignments: { where: { endedAt: null }, select: { machine: { select: { id: true, hostname: true } } } },
      },
    }),
  ]);
  if (!machine) throw HttpError.notFound("Komputer tidak ditemukan");
  if (!employee) throw HttpError.notFound("Karyawan tidak ditemukan");
  if (!employee.isActive) throw HttpError.badRequest("Karyawan tidak aktif");
  if (!ASSIGNABLE.includes(machine.type)) throw HttpError.badRequest("Hanya PC atau laptop yang bisa ditugaskan");
  if (machine.isShared) throw HttpError.badRequest("Komputer bersama tidak bisa ditugaskan ke satu karyawan");

  const other = employee.assignments.find((a) => a.machine.id !== id);
  if (other) {
    throw HttpError.conflict(`${employee.name} sudah memakai ${other.machine.hostname}, lepaskan dulu`);
  }
  if (employee.assignments.some((a) => a.machine.id === id)) {
    throw HttpError.conflict(`${employee.name} sudah ditugaskan ke komputer ini`);
  }

  const now = new Date();
  await prisma.$transaction([
    prisma.machineAssignment.updateMany({ where: { machineId: id, endedAt: null }, data: { endedAt: now } }),
    prisma.machineAssignment.create({
      data: { machineId: id, employeeId, assignedById: actorId, startedAt: now },
    }),
  ]);
  return { machine, employee: { id: employee.id, name: employee.name } };
}

export async function unassignMachine(id: string) {
  const machine = await prisma.machine.findUnique({ where: { id }, select: { id: true, hostname: true } });
  if (!machine) throw HttpError.notFound("Komputer tidak ditemukan");

  const { count } = await prisma.machineAssignment.updateMany({
    where: { machineId: id, endedAt: null },
    data: { endedAt: new Date() },
  });
  if (count === 0) throw HttpError.badRequest("Komputer ini tidak sedang dipakai siapa pun");
  return machine;
}

export async function deleteMachine(id: string) {
  const machine = await prisma.machine.findUnique({ where: { id }, select: { id: true, hostname: true } });
  if (!machine) throw HttpError.notFound("Komputer tidak ditemukan");
  await prisma.machine.delete({ where: { id } });
  return machine;
}

// ------------------------------------------------------------

async function assertAssetTagFree(assetTag: string, exceptMachineId?: string) {
  const used = await prisma.machine.findFirst({
    where: { assetTag, ...(exceptMachineId && { id: { not: exceptMachineId } }) },
    select: { hostname: true },
  });
  if (used) throw HttpError.conflict(`Asset tag ${assetTag} sudah dipakai ${used.hostname}`);
}

async function assertMacsFree(macs: string[], exceptMachineId?: string) {
  if (!macs.length) return;
  const used = await prisma.networkInterface.findFirst({
    where: { macAddress: { in: macs }, ...(exceptMachineId && { machineId: { not: exceptMachineId } }) },
    select: { macAddress: true, machine: { select: { hostname: true } } },
  });
  if (used) throw HttpError.conflict(`MAC ${used.macAddress} sudah dipakai ${used.machine.hostname}`);
}

async function assertExists(id: string) {
  const exists = await prisma.machine.count({ where: { id } });
  if (!exists) throw HttpError.notFound("Komputer tidak ditemukan");
}

/** Ringkasan untuk kolom tabel: "Ryzen 9 7950X", "64 GB", "RTX 4090" */
function summarizeSpecs(components: { type: ComponentType; model: string; capacity: string | null }[]) {
  const cpu = components.filter((c) => c.type === ComponentType.CPU).map((c) => c.model);
  const gpu = components.filter((c) => c.type === ComponentType.GPU).map((c) => c.model);

  let ramGb = 0;
  for (const c of components.filter((c) => c.type === ComponentType.RAM)) {
    const m = c.capacity?.match(/([\d.]+)\s*(GB|MB|TB)/i);
    if (!m) continue;
    const v = parseFloat(m[1]!);
    const unit = m[2]!.toUpperCase();
    ramGb += unit === "TB" ? v * 1024 : unit === "MB" ? v / 1024 : v;
  }

  return {
    cpu: cpu.join(", ") || null,
    ram: ramGb ? `${Math.round(ramGb)} GB` : null,
    gpu: gpu.join(", ") || null,
  };
}

export type MachineListItem = Awaited<ReturnType<typeof listMachines>>[number];
