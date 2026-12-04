import { z } from "zod";
import { DeviceType, MachineSource, MachineStatus } from "../../generated/prisma/client.js";
import { ASSET_TAG_REGEX } from "../../lib/asset-tag.js";

const text = (max: number) => z.string().trim().max(max).nullable().optional();
const macRegex = /^([0-9A-Fa-f]{2}[:-]?){5}[0-9A-Fa-f]{2}$/;
const assetTag = z
  .string()
  .trim()
  .toUpperCase()
  .regex(ASSET_TAG_REGEX, "Asset tag hanya huruf besar, angka dan '-', 3-30 karakter");

export const machineIdParam = z.object({ id: z.uuid("ID tidak valid") });

export const listMachinesQuery = z.object({
  search: z.string().trim().optional(),
  status: z.enum(MachineStatus).optional(),
  type: z.enum(DeviceType).optional(),
  source: z.enum(MachineSource).optional(),
  isShared: z.stringbool().optional(),
});

/** Perangkat manual: server, MikroTik, NAS, printer, dll. */
export const createMachineSchema = z
  .object({
    hostname: z.string().trim().min(1, "Nama perangkat wajib diisi").max(100),
    type: z.enum(DeviceType),
    assetTag: assetTag.optional(), // kosong = dibuat otomatis
    ipAddress: text(45),
    macAddresses: z.array(z.string().trim().regex(macRegex, "Format MAC tidak valid")).max(16).default([]),
    brand: text(100),
    model: text(100),
    serialNumber: text(200),
    location: text(100),
    os: text(200),
    isShared: z.boolean().default(false),
    sharedLabel: text(100),
    notes: text(2000),
  })
  .refine((v) => !v.isShared || !!v.sharedLabel, {
    message: "Komputer bersama wajib punya label",
    path: ["sharedLabel"],
  });

/** Field yang selalu boleh diubah */
const commonFields = {
  assetTag: assetTag.optional(),
  // Remote Avica: password disimpan terenkripsi, null = hapus
  avicaId: text(50),
  avicaPassword: z.string().max(100).nullable().optional(),
  brand: text(100),
  model: text(100),
  serialNumber: text(200),
  location: text(100),
  isShared: z.boolean().optional(),
  sharedLabel: text(100),
  notes: text(2000),
};

/** Field identitas: hanya untuk perangkat MANUAL (agent/export mengatur sendiri) */
const manualOnlyFields = {
  hostname: z.string().trim().min(1).max(100).optional(),
  type: z.enum(DeviceType).optional(),
  ipAddress: text(45),
  os: text(200),
  macAddresses: z.array(z.string().trim().regex(macRegex, "Format MAC tidak valid")).max(16).optional(),
};
export const MANUAL_ONLY_KEYS = Object.keys(manualOnlyFields);

export const updateMachineSchema = z
  .object({ ...commonFields, ...manualOnlyFields })
  .refine((v) => Object.keys(v).length > 0, { message: "Tidak ada data yang diubah" });

export const assignSchema = z.object({
  employeeId: z.uuid("ID karyawan tidak valid"),
});

export const metricsQuery = z.object({
  hours: z.coerce.number().int().min(1).max(24 * 7).default(24),
});

export type ListMachinesQuery = z.infer<typeof listMachinesQuery>;
export type CreateMachineInput = z.infer<typeof createMachineSchema>;
export type UpdateMachineInput = z.infer<typeof updateMachineSchema>;
