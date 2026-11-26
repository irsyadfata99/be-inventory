import cron, { type ScheduledTask } from "node-cron";
import { env } from "../config/env.js";
import { logger } from "../lib/logger.js";
import { runMikrotikSync } from "./mikrotik-sync.js";
import { runOfflineCheck } from "./offline-check.js";
import { runMetricsPrune } from "./metrics-prune.js";

const tasks: ScheduledTask[] = [];

function wrap(name: string, fn: () => Promise<unknown>) {
  return async () => {
    try {
      await fn();
    } catch (err) {
      logger.error({ err }, `Job ${name} gagal`);
    }
  };
}

export function startJobs() {
  const tz = { timezone: "Asia/Jakarta", noOverlap: true };

  tasks.push(
    cron.schedule("*/30 * * * * *", wrap("offline-check", runOfflineCheck), tz),
  );
  tasks.push(
    cron.schedule("0 3 * * *", wrap("metrics-prune", runMetricsPrune), tz),
  );

  if (env.MIKROTIK_ENABLED) {
    tasks.push(
      cron.schedule(
        env.MIKROTIK_SYNC_CRON,
        wrap("mikrotik-sync", runMikrotikSync),
        tz,
      ),
    );
    logger.info(`Job MikroTik aktif (${env.MIKROTIK_SYNC_CRON})`);
  } else {
    logger.warn("Job MikroTik dimatikan (MIKROTIK_ENABLED=false)");
  }
}

export async function stopJobs() {
  await Promise.all(tasks.map((t) => t.stop()));
}
