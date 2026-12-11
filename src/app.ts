import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { pinoHttp } from "pino-http";
import { env } from "./config/env.js";
import { logger } from "./lib/logger.js";
import { errorHandler, notFoundHandler } from "./middleware/error-handler.js";
import { authRoutes } from "./modules/auth/auth.routes.js";
import { usersRoutes } from "./modules/users/users.routes.js";
import { masterRoutes } from "./modules/master/master.routes.js";
import { employeesRoutes } from "./modules/employees/employees.routes.js";
import { agentRoutes } from "./modules/agent/agent.routes.js";
import { machinesRoutes } from "./modules/machines/machines.routes.js";
import { powerRoutes } from "./modules/power/power.routes.js";
import { componentsRoutes } from "./modules/components/components.routes.js";
import { networkRoutes } from "./modules/network/network.routes.js";
import { dashboardRoutes } from "./modules/dashboard/dashboard.routes.js";
import { auditLogsRoutes } from "./modules/audit-logs/audit-logs.routes.js";
import { exportRoutes } from "./modules/export/export.routes.js";
import { publicRoutes } from "./modules/public/public.routes.js";
import { requireAuth } from "./middleware/auth.js";
import { sseHandler } from "./lib/sse.js";

export function createApp() {
  const app = express();

  // Di belakang Nginx (VPS + frontend) -> supaya req.ip berisi IP asli
  app.set("trust proxy", env.TRUST_PROXY);

  app.use(helmet());
  app.use(
    cors({
      origin: env.CORS_ORIGIN.split(",").map((o) => o.trim()),
      credentials: true,
    }),
  );
  app.use(express.json({ limit: "1mb" }));
  app.use(cookieParser());
  // Jangan log request rutin (health check & heartbeat agent tiap 30 detik) supaya log tidak penuh
  const QUIET = ["/api/health", "/api/agent/heartbeat"];
  app.use(pinoHttp({ logger, autoLogging: { ignore: (req) => QUIET.includes(req.url ?? "") } }));

  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok", time: new Date().toISOString() });
  });

  app.use("/api/auth", authRoutes);
  app.use("/api/users", usersRoutes);
  app.use("/api/master", masterRoutes);
  app.use("/api/employees", employeesRoutes);
  app.use("/api/agent", agentRoutes);
  app.use("/api/machines", powerRoutes); // /power-bulk, /:id/power (sebelum machinesRoutes)
  app.use("/api/machines", machinesRoutes);
  app.use("/api/components", componentsRoutes);
  app.use("/api/network", networkRoutes);
  app.use("/api/dashboard", dashboardRoutes);
  app.use("/api/audit-logs", auditLogsRoutes);
  app.use("/api/export", exportRoutes);
  app.use("/api/public", publicRoutes); // tanpa login (scan QR stiker)
  app.get("/api/events", requireAuth, sseHandler); // realtime (SSE)

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
