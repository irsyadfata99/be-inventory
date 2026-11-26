import { env } from "../../config/env.js";
import { prisma } from "../../lib/prisma.js";
import { HttpError } from "../../lib/http-error.js";
import { verifyImapCredentials } from "../../lib/imap-auth.js";
import { signToken } from "../../lib/jwt.js";
import type { LoginInput } from "./auth.schema.js";

export async function login({ email, password }: LoginInput) {
  if (!email.endsWith(`@${env.ALLOWED_EMAIL_DOMAIN}`)) {
    throw HttpError.unauthorized(`Gunakan email @${env.ALLOWED_EMAIL_DOMAIN}`);
  }

  const valid = await verifyImapCredentials(email, password);
  if (!valid) throw HttpError.unauthorized("Email atau password salah");

  const user = await prisma.user.findUnique({ where: { email } });
  if (!user)
    throw HttpError.forbidden("Akun email ini belum terdaftar di Inventory");
  if (!user.isActive)
    throw HttpError.forbidden("Akun dinonaktifkan, hubungi Admin");

  const updated = await prisma.user.update({
    where: { id: user.id },
    data: { lastLoginAt: new Date() },
    select: { id: true, email: true, name: true, role: true },
  });

  return { user: updated, token: signToken(user.id) };
}
