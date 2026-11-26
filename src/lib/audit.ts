import type { Request } from "express";
import { Prisma } from "../generated/prisma/client.js";
import { prisma } from "./prisma.js";
import { logger } from "./logger.js";

interface AuditInput {
  action: string;
  entityType: string;
  entityId?: string | null;
  metadata?: Prisma.InputJsonValue;
  actorId?: string | null;
}

/** Catat audit log. Tidak pernah melempar error supaya request utama tetap jalan. */
export async function writeAudit(
  req: Request | null,
  input: AuditInput,
): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId ?? null,
        metadata: input.metadata,
        actorId: input.actorId ?? req?.user?.id ?? null,
        ipAddress: req?.ip ?? null,
      },
    });
  } catch (err) {
    logger.error({ err, action: input.action }, "Gagal menulis audit log");
  }
}
