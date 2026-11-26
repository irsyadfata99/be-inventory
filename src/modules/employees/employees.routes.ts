import { Router } from "express";
import { Role } from "../../generated/prisma/client.js";
import { requireAuth, requireRole } from "../../middleware/auth.js";
import * as ctrl from "./employees.controller.js";

export const employeesRoutes = Router();

// SPV hanya bisa melihat
const canWrite = requireRole(Role.SUPERADMIN, Role.ADMIN, Role.IT_SUPPORT);

employeesRoutes.use(requireAuth);

employeesRoutes.get("/", ctrl.list);
employeesRoutes.get("/:id", ctrl.get);
employeesRoutes.post("/", canWrite, ctrl.create);
employeesRoutes.patch("/:id", canWrite, ctrl.update);
employeesRoutes.delete("/:id", canWrite, ctrl.remove);
