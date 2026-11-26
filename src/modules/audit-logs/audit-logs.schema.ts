import { z } from "zod";

export const auditLogQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  actorId: z.uuid().optional(),
  action: z.string().trim().optional(), // awalan, contoh: "machine." atau "component.changed"
  entityType: z.string().trim().optional(),
  entityId: z.string().trim().optional(),
  from: z.iso.date().optional(), // YYYY-MM-DD
  to: z.iso.date().optional(),
});

export type AuditLogQuery = z.infer<typeof auditLogQuery>;
