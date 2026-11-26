import type { CookieOptions, RequestHandler } from "express";
import { env } from "../../config/env.js";
import { AUTH_COOKIE, tokenMaxAge } from "../../lib/jwt.js";
import { writeAudit } from "../../lib/audit.js";
import { loginSchema } from "./auth.schema.js";
import * as authService from "./auth.service.js";

const cookieBase: CookieOptions = {
  httpOnly: true,
  secure: env.COOKIE_SECURE,
  sameSite: "lax",
  path: "/",
};

export const login: RequestHandler = async (req, res) => {
  const input = loginSchema.parse(req.body);
  const { user, token } = await authService.login(input);

  res.cookie(AUTH_COOKIE, token, { ...cookieBase, maxAge: tokenMaxAge(token) });
  await writeAudit(req, {
    action: "auth.login",
    entityType: "user",
    entityId: user.id,
    actorId: user.id,
  });

  res.json({ user });
};

export const logout: RequestHandler = async (req, res) => {
  if (req.user) {
    await writeAudit(req, {
      action: "auth.logout",
      entityType: "user",
      entityId: req.user.id,
    });
  }
  res.clearCookie(AUTH_COOKIE, cookieBase);
  res.json({ ok: true });
};

export const me: RequestHandler = (req, res) => {
  res.json({ user: req.user });
};
