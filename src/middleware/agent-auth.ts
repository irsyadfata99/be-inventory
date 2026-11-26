import type { RequestHandler } from "express";
import { env } from "../config/env.js";
import { prisma } from "../lib/prisma.js";
import { HttpError } from "../lib/http-error.js";
import { hashToken, safeEqual } from "../lib/token.js";

/** Untuk registrasi agent baru: header X-Enroll-Key harus sama dengan AGENT_ENROLL_KEY */
export const requireEnrollKey: RequestHandler = (req, _res, next) => {
  const key = req.get("x-enroll-key") ?? "";
  if (!safeEqual(key, env.AGENT_ENROLL_KEY))
    throw HttpError.unauthorized("Enroll key tidak valid");
  next();
};

/** Untuk heartbeat & laporan spesifikasi: Authorization: Bearer <token agent> */
export const requireAgent: RequestHandler = async (req, _res, next) => {
  const header = req.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) throw HttpError.unauthorized("Token agent tidak ada");

  const machine = await prisma.machine.findUnique({
    where: { agentTokenHash: hashToken(token) },
    select: { id: true, hostname: true },
  });
  if (!machine)
    throw HttpError.unauthorized("Token agent tidak valid, registrasi ulang");

  req.agentMachine = machine;
  next();
};
