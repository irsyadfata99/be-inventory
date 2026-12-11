import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { requireAgent, requireEnrollKey } from "../../middleware/agent-auth.js";
import * as ctrl from "./agent.controller.js";

const registerLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: "draft-8",
  legacyHeaders: false,
});

export const agentRoutes = Router();

agentRoutes.post("/register", registerLimiter, requireEnrollKey, ctrl.register);
agentRoutes.post("/heartbeat", requireAgent, ctrl.heartbeat);
agentRoutes.put("/inventory", requireAgent, ctrl.inventory);
agentRoutes.post("/commands/:id/ack", requireAgent, ctrl.ackCommand);
