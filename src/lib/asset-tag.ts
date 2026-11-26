import { randomInt } from "node:crypto";
import { DeviceType, Prisma } from "../generated/prisma/client.js";
import { prisma } from "./prisma.js";
import { env } from "../config/env.js";

type Db = Prisma.TransactionClient | typeof prisma;

const PREFIX: Record<DeviceType, string> = {
  PC: "PC",
  LAPTOP: "LT",
  SERVER: "SRV",
  NETWORK: "NET",
  NAS: "NAS",
  PRINTER: "PRN",
  OTHER: "OTH",
};

export const ASSET_TAG_REGEX = /^[A-Z0-9][A-Z0-9-]{2,29}$/;

/** Asset tag berikutnya untuk jenis ini: ME-PC-001, ME-PC-002, ... */
export async function nextAssetTag(db: Db, type: DeviceType): Promise<string> {
  const prefix = `ME-${PREFIX[type]}-`;
  const rows = await db.machine.findMany({
    where: { assetTag: { startsWith: prefix } },
    select: { assetTag: true },
  });
  let max = 0;
  for (const r of rows) {
    const n = Number(r.assetTag!.slice(prefix.length));
    if (Number.isInteger(n) && n > max) max = n;
  }
  return `${prefix}${String(max + 1).padStart(3, "0")}`;
}

// Tanpa huruf/angka yang mirip (0/O, 1/l/I) supaya mudah dibaca kalau diketik manual
const ALPHABET = "23456789abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ";

/** Token acak 10 karakter (~57 bit), aman dari tebak-tebakan */
export function newPublicToken(): string {
  let out = "";
  for (let i = 0; i < 10; i++) out += ALPHABET[randomInt(ALPHABET.length)];
  return out;
}

/** Isi assetTag & publicToken kalau belum ada. Dipanggil setiap mesin baru dibuat. */
export async function ensureAssetIdentity(db: Db, machineId: string) {
  const m = await db.machine.findUnique({
    where: { id: machineId },
    select: { type: true, assetTag: true, publicToken: true },
  });
  if (!m || (m.assetTag && m.publicToken)) return;
  await db.machine.update({
    where: { id: machineId },
    data: {
      ...(!m.assetTag && { assetTag: await nextAssetTag(db, m.type) }),
      ...(!m.publicToken && { publicToken: newPublicToken() }),
    },
  });
}

export function publicUrl(token: string): string {
  return `${env.PUBLIC_BASE_URL.replace(/\/+$/, "")}/a/${token}`;
}
