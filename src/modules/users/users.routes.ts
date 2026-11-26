import { Router } from "express";
import { Role } from "../../generated/prisma/client.js";
import { requireAuth, requireRole } from "../../middleware/auth.js";
import * as ctrl from "./users.controller.js";

export const usersRoutes = Router();

usersRoutes.use(requireAuth, requireRole(Role.SUPERADMIN, Role.ADMIN));

usersRoutes.get("/", ctrl.list);
usersRoutes.get("/:id", ctrl.get);
usersRoutes.post("/", ctrl.create);
usersRoutes.patch("/:id", ctrl.update);
usersRoutes.delete("/:id", ctrl.remove);
