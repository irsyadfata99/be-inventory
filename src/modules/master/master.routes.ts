import { Router } from "express";
import { Role } from "../../generated/prisma/client.js";
import { requireAuth, requireRole } from "../../middleware/auth.js";
import * as ctrl from "./master.controller.js";

// /api/master/:type  -> type: groups | positions | levels | departments
export const masterRoutes = Router();

const canWrite = requireRole(Role.SUPERADMIN, Role.ADMIN, Role.SPV);

masterRoutes.use(requireAuth);

masterRoutes.get("/:type", ctrl.list);
masterRoutes.post("/:type", canWrite, ctrl.create);
masterRoutes.patch("/:type/:id", canWrite, ctrl.update);
masterRoutes.delete("/:type/:id", canWrite, ctrl.remove);
