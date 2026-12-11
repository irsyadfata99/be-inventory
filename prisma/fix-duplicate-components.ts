// Perbaikan sekali jalan untuk bug RAM menumpuk (komponen agent dobel).
// Mencari perangkat yang komponen agent-nya dobel dari beberapa kali sync,
// lalu MENGHAPUS komponen agent aktif perangkat itu. Agent akan mengirim ulang
// spesifikasi saat service restart / maksimal 6 jam lagi (dianggap laporan pertama,
// jadi tidak membuat riwayat "removed" palsu). Komponen MANUAL tidak disentuh.
//
// Cek dulu:  npx tsx prisma/fix-duplicate-components.ts
// Eksekusi:  npx tsx prisma/fix-duplicate-components.ts --apply
import "dotenv/config";
import { prisma } from "../src/lib/prisma.js";

const APPLY = process.argv.includes("--apply");
const BATCH_MS = 60_000; // komponen dari satu kali sync dibuat dalam hitungan detik

function key(c: { type: string; serialNumber: string | null; slot: string | null; model: string }) {
  const sn = c.serialNumber?.trim();
  return sn ? `${c.type}|sn:${sn}` : `${c.type}|${c.slot ?? ""}|${c.model}`;
}

async function main() {
  const rows = await prisma.component.findMany({
    where: { source: "AGENT", removedAt: null },
    select: {
      id: true,
      machineId: true,
      type: true,
      serialNumber: true,
      slot: true,
      model: true,
      firstSeenAt: true,
      machine: { select: { hostname: true } },
    },
    orderBy: { firstSeenAt: "asc" },
  });

  // machineId -> key -> daftar waktu dibuat
  const byMachine = new Map<string, { hostname: string; ids: string[]; groups: Map<string, Date[]> }>();
  for (const r of rows) {
    let m = byMachine.get(r.machineId);
    if (!m) {
      m = { hostname: r.machine.hostname, ids: [], groups: new Map() };
      byMachine.set(r.machineId, m);
    }
    m.ids.push(r.id);
    const k = key(r);
    m.groups.set(k, [...(m.groups.get(k) ?? []), r.firstSeenAt]);
  }

  const affected: { id: string; hostname: string; count: number }[] = [];
  for (const [machineId, m] of byMachine) {
    // Dobel = kunci yang sama muncul dari sync yang BERBEDA (selisih waktu > 1 menit)
    const dup = [...m.groups.values()].some(
      (times) => times.length > 1 && times[times.length - 1]!.getTime() - times[0]!.getTime() > BATCH_MS,
    );
    if (dup) affected.push({ id: machineId, hostname: m.hostname, count: m.ids.length });
  }

  if (!affected.length) {
    console.log("Tidak ada perangkat dengan komponen dobel.");
    return;
  }
  for (const a of affected) console.log(`${a.hostname}: ${a.count} komponen agent aktif`);

  if (!APPLY) {
    console.log(`\n${affected.length} perangkat terdampak. Jalankan lagi dengan --apply untuk membersihkan.`);
    return;
  }
  const { count } = await prisma.component.deleteMany({
    where: { machineId: { in: affected.map((a) => a.id) }, source: "AGENT" },
  });
  console.log(`\nDihapus ${count} komponen. Restart service agent di PC tersebut supaya spesifikasi dikirim ulang:`);
  console.log("  sc stop MotioneggInventoryAgent && sc start MotioneggInventoryAgent");
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
