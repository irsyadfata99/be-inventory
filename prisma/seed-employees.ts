// Import data karyawan awal (dari tabel HR, mulai nomor 3).
// Aman dijalankan berkali-kali: master di-upsert, karyawan dengan nama sama dilewati.
// Jalankan: npx tsx prisma/seed-employees.ts
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});

type Row = [
  name: string,
  group: string,
  position: string,
  level: string,
  depts: string[],
];

const rows: Row[] = [
  [
    "Mochamad Teguh Imanudin",
    "PRD",
    "Technical Director",
    "Head of Technical",
    ["Management", "LRC SPV", "TD"],
  ],
  [
    "Anggia Kurnia Dewi",
    "PRD",
    "Creative Director",
    "Head of Creative",
    ["Management", "LRC SPV", "Art Dept"],
  ],
  [
    "Zakaria Al Anshori",
    "MNG",
    "Project Manager",
    "Project Manager",
    ["Management", "Art"],
  ],
  ["Nurlaila Syafitri", "MNG", "HRD", "HRD", ["Management"]],
  ["Haqsa Azhardy", "PRD", "LRC Artist", "Lead", ["LRC"]],
  ["Annisa Nadhila Issadi", "PRD", "LRC Artist", "Lead", ["LRC"]],
  ["Yanuar Btara Restafianto", "PRD", "LRC Artist", "Middle", ["LRC"]],
  ["Ekwin Paradika", "PRD", "LRC Artist", "Senior", ["LRC"]],
  ["Alfitrah Magribi", "PRD", "LRC Artist", "Middle", ["LRC"]],
  ["Maulana Fisqal", "PRD", "LRC Artist", "Middle", ["LRC"]],
  ["Aldi Andoko", "PRD", "LRC Artist", "Middle", ["LRC"]],
  ["Bayu Prasetyo", "PRD", "LRC Artist", "Middle", ["LRC"]],
  ["Irsyad Fata Al Aidi", "MNG", "IT Support", "Staff", ["IT"]],
  ["Rizky Bagus Sadewa", "PRD", "LRC Artist", "Middle", ["LRC"]],
  [
    "Maghfira Muthia Khansa",
    "MNG",
    "Production",
    "Middle",
    ["Production Coordinator"],
  ],
];

async function main() {
  let created = 0;
  let skipped = 0;

  for (const [name, group, position, level, depts] of rows) {
    const exists = await prisma.employee.findFirst({ where: { name } });
    if (exists) {
      skipped++;
      continue;
    }

    const [g, p, l] = await Promise.all([
      prisma.employeeGroup.upsert({
        where: { name: group },
        update: {},
        create: { name: group },
      }),
      prisma.position.upsert({
        where: { name: position },
        update: {},
        create: { name: position },
      }),
      prisma.level.upsert({
        where: { name: level },
        update: {},
        create: { name: level },
      }),
    ]);

    await prisma.employee.create({
      data: {
        name,
        groupId: g.id,
        positionId: p.id,
        levelId: l.id,
        departments: {
          connectOrCreate: depts.map((d) => ({
            where: { name: d },
            create: { name: d },
          })),
        },
      },
    });
    created++;
  }

  console.log(
    `Selesai: ${created} karyawan dibuat, ${skipped} dilewati (sudah ada).`,
  );
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
