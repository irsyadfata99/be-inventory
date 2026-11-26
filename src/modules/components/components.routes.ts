import { Router } from "express";
import { Role } from "../../generated/prisma/client.js";
import { requireAuth, requireRole } from "../../middleware/auth.js";
import * as ctrl from "./components.controller.js";

export const componentsRoutes = Router();

const canWrite = requireRole(Role.SUPERADMIN, Role.ADMIN, Role.IT_SUPPORT);

componentsRoutes.use(requireAuth);

componentsRoutes.get("/", ctrl.list); // ?machineId=...&includeRemoved=true
componentsRoutes.post("/", canWrite, ctrl.create);
componentsRoutes.patch("/:id", canWrite, ctrl.update);
componentsRoutes.delete("/:id", canWrite, ctrl.remove);
