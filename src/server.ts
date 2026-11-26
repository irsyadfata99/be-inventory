import { createApp } from "./app.js";
import { env } from "./config/env.js";
import { logger } from "./lib/logger.js";
import { prisma } from "./lib/prisma.js";
import { startJobs, stopJobs } from "./jobs/index.js";

async function main() {
  await prisma.$connect();
  logger.info("Database terhubung");

  const app = createApp();
  const server = app.listen(env.PORT, () => {
    logger.info(
      `Backend inventory jalan di port ${env.PORT} (${env.NODE_ENV})`,
    );
  });
  startJobs();

  const shutdown = async (signal: string) => {
    logger.info(`${signal} diterima, mematikan server...`);
    await stopJobs();
    server.close(async () => {
      await prisma.$disconnect();
      process.exit(0);
    });
    server.closeAllConnections(); // putus koneksi SSE yang masih terbuka
    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

main().catch((err) => {
  logger.fatal({ err }, "Gagal start server");
  process.exit(1);
});
