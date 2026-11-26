import {
  MachineSource,
  MachineStatus,
  NetworkSource,
} from "../generated/prisma/client.js";
import { prisma } from "../lib/prisma.js";
import { logger } from "../lib/logger.js";
import { mikrotik } from "../lib/mikrotik.js";
import { normalizeMac } from "../lib/token.js";
import { broadcast } from "../lib/sse.js";
import { inSubnets, isRandomMac } from "../lib/net.js";
import { env } from "../config/env.js";

interface Seen {
  mac: string;
  ip: string;
  hostname: string | null;
  source: NetworkSource;
}

/**
 * Tarik DHCP lease + ARP dari MikroTik, simpan ke network_devices,
 * dan tandai perangkat MANUAL yang terlihat sebagai ONLINE.
 */
export async function runMikrotikSync() {
  // Berurutan (bukan paralel): RouterOS REST lebih stabil satu request per waktu
  const leases = await mikrotik.dhcpLeases();
  const arp = await mikrotik.arp();
  const seen = new Map<string, Seen>();

  for (const a of arp) {
    if (
      !a["mac-address"] ||
      !a.address ||
      a.invalid === "true" ||
      a.disabled === "true"
    )
      continue;
    if (a.complete === "false") continue;
    const mac = normalizeMac(a["mac-address"]);
    seen.set(mac, {
      mac,
      ip: a.address,
      hostname: null,
      source: NetworkSource.ARP,
    });
  }
  // DHCP lebih diutamakan karena ada hostname
  for (const l of leases) {
    if (
      !l["mac-address"] ||
      !l.address ||
      l.status !== "bound" ||
      l.disabled === "true"
    )
      continue;
    const mac = normalizeMac(l["mac-address"]);
    seen.set(mac, {
      mac,
      ip: l.address,
      hostname: l["host-name"] ?? null,
      source: NetworkSource.DHCP,
    });
  }

  // Buang yang bukan dari LAN kantor (sisi WAN, link-local, subnet lain)
  for (const [mac, d] of seen) {
    if (!inSubnets(d.ip, env.MIKROTIK_LAN_SUBNETS)) seen.delete(mac);
  }

  const macs = [...seen.keys()];
  const interfaces = await prisma.networkInterface.findMany({
    where: { macAddress: { in: macs } },
    select: {
      macAddress: true,
      machineId: true,
      machine: { select: { source: true } },
    },
  });
  const byMac = new Map(interfaces.map((i) => [i.macAddress, i]));
  const now = new Date();

  for (const d of seen.values()) {
    const machineId = byMac.get(d.mac)?.machineId ?? null;
    await prisma.networkDevice.upsert({
      where: { macAddress: d.mac },
      create: {
        macAddress: d.mac,
        ipAddress: d.ip,
        hostname: d.hostname,
        source: d.source,
        machineId,
        isRandomMac: isRandomMac(d.mac),
        lastSeenAt: now,
      },
      update: {
        ipAddress: d.ip,
        source: d.source,
        isRandomMac: isRandomMac(d.mac),
        lastSeenAt: now,
        ...(d.hostname && { hostname: d.hostname }),
        ...(machineId && { machineId }),
      },
    });
  }

  // Perangkat MANUAL yang terlihat di jaringan -> ONLINE
  const manualIds = [
    ...new Set(
      interfaces
        .filter((i) => i.machine.source === MachineSource.MANUAL)
        .map((i) => i.machineId),
    ),
  ];
  if (manualIds.length) {
    const wasOffline = await prisma.machine.findMany({
      where: { id: { in: manualIds }, status: { not: MachineStatus.ONLINE } },
      select: { id: true },
    });
    await prisma.machine.updateMany({
      where: { id: { in: manualIds } },
      data: { status: MachineStatus.ONLINE, lastSeenAt: now },
    });
    for (const m of wasOffline)
      broadcast("machine.status", { id: m.id, status: MachineStatus.ONLINE });
  }

  // Bersihkan data lama di luar subnet yang belum terhubung ke perangkat
  if (env.MIKROTIK_LAN_SUBNETS.length) {
    const stale = await prisma.networkDevice.findMany({
      where: { machineId: null },
      select: { id: true, ipAddress: true },
    });
    const outside = stale
      .filter((d) => !inSubnets(d.ipAddress, env.MIKROTIK_LAN_SUBNETS))
      .map((d) => d.id);
    if (outside.length)
      await prisma.networkDevice.deleteMany({ where: { id: { in: outside } } });
  }

  const unmatched = await prisma.networkDevice.count({
    where: { machineId: null, ignored: false, isRandomMac: false },
  });
  const result = { seen: seen.size, matched: interfaces.length, unmatched };
  broadcast("network.sync", { ...result, at: now });
  logger.debug(result, "Sync MikroTik selesai");
  return result;
}
