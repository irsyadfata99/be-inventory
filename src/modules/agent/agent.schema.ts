import { z } from "zod";
import { ComponentType } from "../../generated/prisma/client.js";

// Agent hanya mendeteksi PC atau LAPTOP (dari chassis type)
const agentDeviceType = z.enum(["PC", "LAPTOP"]).default("PC");

const interfaceSchema = z.object({
  mac: z.string().trim().min(12).max(17),
  name: z.string().trim().max(200).optional(),
  ip: z.string().trim().max(45).optional(),
});

export const registerSchema = z.object({
  agentId: z.uuid("agentId harus UUID"),
  hostname: z.string().trim().min(1).max(100),
  os: z.string().trim().max(200).optional(),
  agentVersion: z.string().trim().max(50).optional(),
  deviceType: agentDeviceType,
  interfaces: z
    .array(interfaceSchema)
    .min(1, "Minimal 1 network interface")
    .max(16),
});

export const heartbeatSchema = z.object({
  ipAddress: z.string().trim().max(45).optional(),
  loggedInUser: z.string().trim().max(200).nullable().optional(),
  cpuPercent: z.number().min(0).max(100),
  ramPercent: z.number().min(0).max(100),
  gpuPercent: z.number().min(0).max(100).nullable().optional(),
  idle: z.boolean().default(false),
});

const componentSchema = z.object({
  type: z.enum(ComponentType),
  manufacturer: z.string().trim().max(200).optional(),
  model: z.string().trim().min(1).max(300),
  serialNumber: z.string().trim().max(200).optional(),
  capacity: z.string().trim().max(50).optional(),
  slot: z.string().trim().max(100).optional(),
  specs: z.record(z.string(), z.unknown()).optional(),
});

export const inventorySchema = z.object({
  hostname: z.string().trim().min(1).max(100),
  os: z.string().trim().max(200).optional(),
  agentVersion: z.string().trim().max(50).optional(),
  interfaces: z.array(interfaceSchema).max(16).default([]),
  components: z.array(componentSchema).max(100),
});

/** File hasil `agent.exe --export` dari PC tanpa jaringan */
export const exportFileSchema = inventorySchema.extend({
  agentId: z.uuid("agentId harus UUID"),
  deviceType: agentDeviceType,
  exportedAt: z.iso.datetime({ offset: true }),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type HeartbeatInput = z.infer<typeof heartbeatSchema>;
export type InventoryInput = z.infer<typeof inventorySchema>;
export type ExportFileInput = z.infer<typeof exportFileSchema>;
export type ComponentInput = z.infer<typeof componentSchema>;
