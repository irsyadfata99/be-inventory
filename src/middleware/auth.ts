import type { RequestHandler } from "express";
import type { Role } from "../generated/prisma/client.js";
import { prisma } from "../lib/prisma.js";
import { AUTH_COOKIE, verifyToken } from "../lib/jwt.js";
import { HttpError } from "../lib/http-error.js";

/** Wajib login. User dicek ulang ke DB supaya akun nonaktif langsung terblokir. */
export const requireAuth: RequestHandler = async (req, _res, next) => {
  const token = req.cookies?.[AUTH_COOKIE] as string | undefined;
  const payload = token ? verifyToken(token) : null;
  if (!payload) throw HttpError.unauthorized();

  const user = await prisma.user.findUnique({
    where: { id: payload.sub },
    select: { id: true, email: true, name: true, role: true, isActive: true },
  });
  if (!user || !user.isActive)
    throw HttpError.unauthorized("Sesi tidak valid, silakan login ulang");

  req.user = {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
  };
  next();
};

/** Batasi akses ke role tertentu. Pakai setelah requireAuth. */
export function requireRole(...roles: Role[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.user) throw HttpError.unauthorized();
    if (!roles.includes(req.user.role)) throw HttpError.forbidden();
    next();
  };
}
