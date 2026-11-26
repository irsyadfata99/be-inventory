import { env } from "../config/env.js";
import { prisma } from "../lib/prisma.js";
import { logger } from "../lib/logger.js";

/** Hapus metric CPU/RAM/GPU yang lebih lama dari METRICS_RETENTION_DAYS */
export async function runMetricsPrune() {
  const cutoff = new Date(Date.now() - env.METRICS_RETENTION_DAYS * 86_400_000);
  const { count } = await prisma.machineMetric.deleteMany({
    where: { createdAt: { lt: cutoff } },
  });
  logger.info({ deleted: count }, "Prune metric selesai");
  return { deleted: count };
}
