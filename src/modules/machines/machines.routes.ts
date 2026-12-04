import { Router } from "express";
import { Role } from "../../generated/prisma/client.js";
import { requireAuth, requireRole } from "../../middleware/auth.js";
import * as ctrl from "./machines.controller.js";

export const machinesRoutes = Router();

const canWrite = requireRole(Role.SUPERADMIN, Role.ADMIN, Role.IT_SUPPORT);
const canDelete = requireRole(Role.SUPERADMIN, Role.ADMIN);

machinesRoutes.use(requireAuth);

machinesRoutes.get("/", ctrl.list);
machinesRoutes.post("/", canWrite, ctrl.create);
machinesRoutes.post("/import", canWrite, ctrl.importExport);
machinesRoutes.post("/wake-offline", canWrite, ctrl.wakeAll);
machinesRoutes.get("/:id", ctrl.get);
machinesRoutes.get("/:id/metrics", ctrl.metrics);
machinesRoutes.patch("/:id", canWrite, ctrl.update);
machinesRoutes.post("/:id/assign", canWrite, ctrl.assign);
machinesRoutes.post("/:id/unassign", canWrite, ctrl.unassign);
machinesRoutes.post("/:id/regenerate-token", canWrite, ctrl.regenerateToken);
machinesRoutes.post("/:id/wake", canWrite, ctrl.wake);
// Semua role yang login boleh melihat password Avica (untuk remote), setiap akses dicatat
machinesRoutes.post("/:id/avica-password", ctrl.revealAvica);
machinesRoutes.delete("/:id", canDelete, ctrl.remove);
