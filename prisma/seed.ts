import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, Role } from "../src/generated/prisma/client.js";

const email = process.env.SEED_SUPERADMIN_EMAIL?.trim().toLowerCase();
const name = process.env.SEED_SUPERADMIN_NAME?.trim() || "Superadmin";
const domain = process.env.ALLOWED_EMAIL_DOMAIN?.trim().toLowerCase();

if (!email || !domain) {
  console.error(
    "SEED_SUPERADMIN_EMAIL dan ALLOWED_EMAIL_DOMAIN wajib diisi di .env",
  );
  process.exit(1);
}
if (!email.endsWith(`@${domain}`)) {
  console.error(`Email superadmin harus @${domain}`);
  process.exit(1);
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});

async function main() {
  const user = await prisma.user.upsert({
    where: { email: email! },
    update: {},
    create: { email: email!, name, role: Role.SUPERADMIN },
  });
  console.log(`Superadmin siap: ${user.email} (${user.role})`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
