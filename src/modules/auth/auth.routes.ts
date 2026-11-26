import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { requireAuth } from "../../middleware/auth.js";
import * as ctrl from "./auth.controller.js";

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Terlalu banyak percobaan login, coba lagi 15 menit lagi" },
});

export const authRoutes = Router();

authRoutes.post("/login", loginLimiter, ctrl.login);
authRoutes.post("/logout", requireAuth, ctrl.logout);
authRoutes.get("/me", requireAuth, ctrl.me);
