import { z } from "zod";
import { ComponentType } from "../../generated/prisma/client.js";

export const componentIdParam = z.object({ id: z.uuid("ID tidak valid") });

const text = (max: number) => z.string().trim().max(max).nullable().optional();

export const createComponentSchema = z.object({
  machineId: z.uuid("ID komputer tidak valid"),
  type: z.enum(ComponentType),
  manufacturer: text(200),
  model: z.string().trim().min(1, "Model wajib diisi").max(300),
  serialNumber: text(200),
  capacity: text(50),
  slot: text(100),
  notes: text(2000),
});

export const updateComponentSchema = createComponentSchema
  .omit({ machineId: true, type: true })
  .partial()
  .refine((v) => Object.keys(v).length > 0, {
    message: "Tidak ada data yang diubah",
  });

export const listComponentsQuery = z.object({
  machineId: z.uuid("ID komputer tidak valid"),
  includeRemoved: z.stringbool().default(false),
});

export type CreateComponentInput = z.infer<typeof createComponentSchema>;
export type UpdateComponentInput = z.infer<typeof updateComponentSchema>;
