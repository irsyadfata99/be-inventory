// Isi assetTag & publicToken untuk perangkat yang sudah ada sebelum fitur stiker.
// Aman dijalankan berkali-kali. Jalankan: npx tsx prisma/backfill-asset-tags.ts
import "dotenv/config";
import { prisma } from "../src/lib/prisma.js";
import { ensureAssetIdentity } from "../src/lib/asset-tag.js";

async function main() {
  const machines = await prisma.machine.findMany({
    where: { OR: [{ assetTag: null }, { publicToken: null }] },
    orderBy: [{ type: "asc" }, { hostname: "asc" }],
    select: { id: true, hostname: true },
  });
  for (const m of machines) {
    await ensureAssetIdentity(prisma, m.id);
    const done = await prisma.machine.findUnique({
      where: { id: m.id },
      select: { assetTag: true },
    });
    console.log(`${done?.assetTag}  ${m.hostname}`);
  }
  console.log(`Selesai: ${machines.length} perangkat diisi.`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
