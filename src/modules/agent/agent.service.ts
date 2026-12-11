import { env } from "../../config/env.js";
import { ComponentSource, MachineSource, MachineStatus, Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../lib/prisma.js";
import { HttpError } from "../../lib/http-error.js";
import { ensureAssetIdentity } from "../../lib/asset-tag.js";
import { generateToken, hashToken, normalizeMac } from "../../lib/token.js";
import type {
  ComponentInput,
  ExportFileInput,
  HeartbeatInput,
  InventoryInput,
  RegisterInput,
} from "./agent.schema.js";

type Tx = Prisma.TransactionClient;
type Iface = RegisterInput["interfaces"][number];

/**
 * Registrasi agent. Mesin dicari berdasarkan agentId, lalu MAC
 * (supaya install ulang agent tidak membuat mesin dobel).
 * Token lama selalu diganti token baru.
 */
export async function register(input: RegisterInput) {
  const macs = input.interfaces.map((i) => normalizeMac(i.mac));
  const token = generateToken();

  const { machine, isNew } = await prisma.$transaction(async (tx) => {
    const existing = await findExisting(tx, input.agentId, macs);

    const data = {
      agentId: input.agentId,
      type: input.deviceType,
      source: MachineSource.AGENT,
      agentTokenHash: hashToken(token),
      hostname: input.hostname,
      os: input.os,
      agentVersion: input.agentVersion,
      lastSeenAt: new Date(),
      status: MachineStatus.ONLINE,
    };

    const m = existing
      ? await tx.machine.update({ where: { id: existing.id }, data })
      : await tx.machine.create({ data });

    await syncInterfaces(tx, m.id, input.interfaces);
    await linkNetworkDevices(tx, m.id, macs);
    await ensureAssetIdentity(tx, m.id);
    return { machine: m, isNew: !existing };
  });

  return {
    machineId: machine.id,
    token,
    heartbeatSeconds: env.AGENT_HEARTBEAT_SECONDS,
    isNew,
  };
}

/**
 * Import file export dari PC tanpa jaringan.
 * Mesin dibuat/diupdate dengan source EXPORT, lalu komponen disinkron.
 */
export async function importExport(input: ExportFileInput) {
  const macs = input.interfaces.map((i) => normalizeMac(i.mac));

  const { machineId, isNew } = await prisma.$transaction(async (tx) => {
    const existing = await findExisting(tx, input.agentId, macs);
    if (existing?.source === MachineSource.AGENT) {
      throw HttpError.conflict(`${existing.hostname} sudah terhubung lewat agent, tidak perlu import`);
    }
    const data = {
      agentId: input.agentId,
      type: input.deviceType,
      source: MachineSource.EXPORT,
      hostname: input.hostname,
      os: input.os,
      agentVersion: input.agentVersion,
      exportedAt: new Date(input.exportedAt),
      status: MachineStatus.OFFLINE,
    };
    const m = existing
      ? await tx.machine.update({ where: { id: existing.id }, data })
      : await tx.machine.create({ data: { ...data, isShared: true, sharedLabel: input.hostname } });
    await ensureAssetIdentity(tx, m.id);
    return { machineId: m.id, isNew: !existing };
  });

  const sync = await syncInventory(machineId, input);
  return { machineId, isNew, ...sync };
}

export async function heartbeat(machineId: string, input: HeartbeatInput) {
  const now = new Date();
  const [machine] = await prisma.$transaction([
    prisma.machine.update({
      where: { id: machineId },
      data: {
        lastSeenAt: now,
        status: input.idle ? MachineStatus.IDLE : MachineStatus.ONLINE,
        ...(input.ipAddress && { ipAddress: input.ipAddress }),
        ...(input.loggedInUser !== undefined && { loggedInUser: input.loggedInUser }),
      },
      select: { id: true, hostname: true, status: true, lastSeenAt: true, ipAddress: true, loggedInUser: true },
    }),
    prisma.machineMetric.create({
      data: {
        machineId,
        cpuPercent: input.cpuPercent,
        ramPercent: input.ramPercent,
        gpuPercent: input.gpuPercent ?? null,
        createdAt: now,
      },
    }),
  ]);
  return { machine, metric: input };
}

/**
 * Sinkron spesifikasi dari agent. Komponen agent yang hilang ditutup (removedAt),
 * yang baru ditambahkan. Komponen MANUAL tidak disentuh.
 */
export async function syncInventory(machineId: string, input: InventoryInput) {
  return prisma.$transaction(async (tx) => {
    await tx.machine.update({
      where: { id: machineId },
      data: { hostname: input.hostname, os: input.os, agentVersion: input.agentVersion },
    });
    if (input.interfaces.length) {
      await syncInterfaces(tx, machineId, input.interfaces);
      await linkNetworkDevices(tx, machineId, input.interfaces.map((i) => normalizeMac(i.mac)));
    }

    const current = await tx.component.findMany({
      where: { machineId, source: ComponentSource.AGENT, removedAt: null },
    });
    const isFirstReport = current.length === 0;

    // Multimap: satu kunci bisa punya BEBERAPA komponen.
    // Penting untuk RAM murah yang semua keping-nya melapor serial/slot yang sama
    // (sebelumnya hanya 1 yang cocok, sisanya dibuat ulang setiap sync -> RAM menumpuk).
    const remaining = new Map<string, typeof current>();
    for (const c of current) {
      const key = componentKey(c);
      const list = remaining.get(key);
      if (list) list.push(c);
      else remaining.set(key, [c]);
    }

    const added: ComponentInput[] = [];
    for (const c of input.components) {
      const key = componentKey(c);
      const match = remaining.get(key)?.shift();
      if (match) {
        // update info kecil (tanpa membuat riwayat baru)
        await tx.component.update({
          where: { id: match.id },
          data: {
            manufacturer: c.manufacturer ?? null,
            capacity: c.capacity ?? null,
            slot: c.slot ?? null,
            specs: (c.specs ?? undefined) as Prisma.InputJsonValue | undefined,
          },
        });
      } else {
        await tx.component.create({
          data: {
            machineId,
            type: c.type,
            manufacturer: c.manufacturer ?? null,
            model: c.model,
            serialNumber: c.serialNumber || null,
            capacity: c.capacity ?? null,
            slot: c.slot ?? null,
            specs: (c.specs ?? undefined) as Prisma.InputJsonValue | undefined,
            source: ComponentSource.AGENT,
          },
        });
        added.push(c);
      }
    }

    const removed = [...remaining.values()].flat();
    if (removed.length) {
      await tx.component.updateMany({
        where: { id: { in: removed.map((r) => r.id) } },
        data: { removedAt: new Date() },
      });
    }

    return {
      isFirstReport,
      added: added.map(summary),
      removed: removed.map(summary),
    };
  });
}

// ------------------------------------------------------------

/** Cari mesin berdasarkan agentId, lalu MAC (supaya tidak dobel) */
async function findExisting(tx: Tx, agentId: string, macs: string[]) {
  return (
    (await tx.machine.findUnique({ where: { agentId } })) ??
    (await tx.networkInterface.findFirst({ where: { macAddress: { in: macs } }, select: { machine: true } }))
      ?.machine ??
    null
  );
}

/** Kunci pencocokan komponen: serial kalau ada, kalau tidak slot + model */
function componentKey(c: { type: string; serialNumber?: string | null; slot?: string | null; model: string }) {
  const sn = c.serialNumber?.trim();
  return sn ? `${c.type}|sn:${sn}` : `${c.type}|${c.slot ?? ""}|${c.model}`;
}

function summary(c: { type: string; model: string; capacity?: string | null; slot?: string | null }) {
  return `${c.type}: ${c.model}${c.capacity ? ` (${c.capacity})` : ""}${c.slot ? ` @ ${c.slot}` : ""}`;
}

async function syncInterfaces(tx: Tx, machineId: string, interfaces: Iface[]) {
  for (const i of interfaces) {
    const mac = normalizeMac(i.mac);
    await tx.networkInterface.upsert({
      where: { macAddress: mac },
      create: { machineId, macAddress: mac, name: i.name, ipAddress: i.ip },
      update: { machineId, name: i.name, ipAddress: i.ip },
    });
  }
}

/** Hubungkan hasil MikroTik (network_devices) yang MAC-nya cocok ke mesin ini */
async function linkNetworkDevices(tx: Tx, machineId: string, macs: string[]) {
  await tx.networkDevice.updateMany({
    where: { macAddress: { in: macs } },
    data: { machineId },
  });
}
