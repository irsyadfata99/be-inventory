import { MachineSource, MachineStatus } from "../generated/prisma/client.js";
import { env } from "../config/env.js";
import { prisma } from "../lib/prisma.js";
import { broadcast } from "../lib/sse.js";

/** Tandai OFFLINE: agent yang heartbeat-nya hilang, dan perangkat manual yang tidak terlihat di MikroTik */
export async function runOfflineCheck() {
  const now = Date.now();
  const rules = [
    { source: MachineSource.AGENT, after: env.OFFLINE_AFTER_SECONDS },
    { source: MachineSource.MANUAL, after: env.MANUAL_OFFLINE_AFTER_SECONDS },
  ];

  let total = 0;
  for (const r of rules) {
    const stale = await prisma.machine.findMany({
      where: {
        source: r.source,
        status: { not: MachineStatus.OFFLINE },
        OR: [
          { lastSeenAt: null },
          { lastSeenAt: { lt: new Date(now - r.after * 1000) } },
        ],
      },
      select: { id: true, hostname: true },
    });
    if (!stale.length) continue;

    await prisma.machine.updateMany({
      where: { id: { in: stale.map((m) => m.id) } },
      data: { status: MachineStatus.OFFLINE },
    });
    for (const m of stale)
      broadcast("machine.status", { id: m.id, status: MachineStatus.OFFLINE });
    total += stale.length;
  }
  return { markedOffline: total };
}
