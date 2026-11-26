import { ComponentSource } from "../../generated/prisma/client.js";
import { prisma } from "../../lib/prisma.js";
import { HttpError } from "../../lib/http-error.js";
import type {
  CreateComponentInput,
  UpdateComponentInput,
} from "./components.schema.js";

/** Komponen aktif, atau termasuk riwayat (removedAt terisi) */
export async function listComponents(
  machineId: string,
  includeRemoved: boolean,
) {
  return prisma.component.findMany({
    where: { machineId, ...(!includeRemoved && { removedAt: null }) },
    orderBy: [{ type: "asc" }, { firstSeenAt: "desc" }],
  });
}

export async function createComponent(input: CreateComponentInput) {
  const machine = await prisma.machine.count({
    where: { id: input.machineId },
  });
  if (!machine) throw HttpError.notFound("Komputer tidak ditemukan");
  return prisma.component.create({
    data: { ...input, source: ComponentSource.MANUAL },
  });
}

/** Komponen AGENT hanya boleh diubah catatannya (data lain dikelola agent) */
export async function updateComponent(id: string, input: UpdateComponentInput) {
  const c = await getActive(id);
  if (c.source === ComponentSource.AGENT) {
    const { notes, ...rest } = input;
    if (Object.keys(rest).length > 0) {
      throw HttpError.badRequest(
        "Komponen terdeteksi agent, hanya catatan yang bisa diubah",
      );
    }
    return prisma.component.update({ where: { id }, data: { notes } });
  }
  return prisma.component.update({ where: { id }, data: input });
}

/** Lepas komponen manual -> jadi riwayat (tidak dihapus permanen) */
export async function removeComponent(id: string) {
  const c = await getActive(id);
  if (c.source === ComponentSource.AGENT) {
    throw HttpError.badRequest(
      "Komponen terdeteksi agent akan hilang otomatis saat dicabut dari PC",
    );
  }
  return prisma.component.update({
    where: { id },
    data: { removedAt: new Date() },
  });
}

async function getActive(id: string) {
  const c = await prisma.component.findUnique({ where: { id } });
  if (!c) throw HttpError.notFound("Komponen tidak ditemukan");
  if (c.removedAt)
    throw HttpError.badRequest("Komponen ini sudah dilepas (riwayat)");
  return c;
}
