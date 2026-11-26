import { z } from "zod";

export const MASTER_TYPES = [
  "groups",
  "positions",
  "levels",
  "departments",
] as const;
export type MasterType = (typeof MASTER_TYPES)[number];

export const masterTypeParam = z.object({
  type: z.enum(MASTER_TYPES, "Jenis master tidak dikenal"),
});

export const masterItemParam = masterTypeParam.extend({
  id: z.uuid("ID tidak valid"),
});

export const masterBodySchema = z.object({
  name: z.string().trim().min(1, "Nama wajib diisi").max(100),
});

export type MasterBody = z.infer<typeof masterBodySchema>;
