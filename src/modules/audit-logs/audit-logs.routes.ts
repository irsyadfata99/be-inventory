import { Router } from "express";
import { Role } from "../../generated/prisma/client.js";
import { requireAuth, requireRole } from "../../middleware/auth.js";
import { auditLogQuery } from "./audit-logs.schema.js";
import * as service from "./audit-logs.service.js";

export const auditLogsRoutes = Router();

auditLogsRoutes.use(requireAuth, requireRole(Role.SUPERADMIN, Role.ADMIN));

auditLogsRoutes.get("/", async (req, res) => {
  const q = auditLogQuery.parse(req.query);
  res.json(await service.listAuditLogs(q));
});

auditLogsRoutes.get("/actions", async (_req, res) => {
  res.json({ actions: await service.listActions() });
});
