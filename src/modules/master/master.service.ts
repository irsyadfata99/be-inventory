import { prisma } from "../../lib/prisma.js";
import { HttpError } from "../../lib/http-error.js";
import type { MasterBody, MasterType } from "./master.schema.js";

// Keempat tabel master punya bentuk yang sama: id, name, createdAt, employees[]
interface MasterRow {
  id: string;
  name: string;
  createdAt: Date;
  _count?: { employees: number };
}
interface MasterDelegate {
  findMany(args: object): Promise<MasterRow[]>;
  findUnique(args: object): Promise<MasterRow | null>;
  create(args: object): Promise<MasterRow>;
  update(args: object): Promise<MasterRow>;
  delete(args: object): Promise<MasterRow>;
}

const delegates: Record<MasterType, MasterDelegate> = {
  groups: prisma.employeeGroup as unknown as MasterDelegate,
  positions: prisma.position as unknown as MasterDelegate,
  levels: prisma.level as unknown as MasterDelegate,
  departments: prisma.department as unknown as MasterDelegate,
};

export const MASTER_LABEL: Record<MasterType, string> = {
  groups: "Group",
  positions: "Position",
  levels: "Level",
  departments: "Dept",
};

const withCount = { _count: { select: { employees: true } } };

export function list(type: MasterType) {
  return delegates[type].findMany({
    include: withCount,
    orderBy: { name: "asc" },
  });
}

export function create(type: MasterType, body: MasterBody) {
  return delegates[type].create({ data: { name: body.name } });
}

export async function update(type: MasterType, id: string, body: MasterBody) {
  await getOrThrow(type, id);
  return delegates[type].update({ where: { id }, data: { name: body.name } });
}

export async function remove(type: MasterType, id: string) {
  const row = await getOrThrow(type, id);
  const used = row._count?.employees ?? 0;
  if (used > 0) {
    throw HttpError.conflict(
      `${MASTER_LABEL[type]} "${row.name}" masih dipakai ${used} karyawan`,
    );
  }
  await delegates[type].delete({ where: { id } });
  return row;
}

async function getOrThrow(type: MasterType, id: string) {
  const row = await delegates[type].findUnique({
    where: { id },
    include: withCount,
  });
  if (!row) throw HttpError.notFound(`${MASTER_LABEL[type]} tidak ditemukan`);
  return row;
}
