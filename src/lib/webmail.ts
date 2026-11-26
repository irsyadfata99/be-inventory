import { env } from "../config/env.js";
import { HttpError } from "./http-error.js";
import { logger } from "./logger.js";

/**
 * Cek apakah mailbox ada di mail server lewat API be-webmail.
 * Nonaktif (selalu true) kalau WEBMAIL_VALIDATE_EMAIL=false.
 *
 * TODO: sesuaikan endpoint & format respons dengan API admin be-webmail.
 */
export async function mailboxExists(email: string): Promise<boolean> {
  if (!env.WEBMAIL_VALIDATE_EMAIL) return true;

  const url = new URL("/api/admin/accounts", env.WEBMAIL_API_URL);
  try {
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${env.WEBMAIL_API_KEY}` },
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);

    const data = (await res.json()) as { accounts?: { email: string }[] };
    return (data.accounts ?? []).some((a) => a.email.toLowerCase() === email);
  } catch (err) {
    logger.error({ err }, "Gagal cek mailbox ke be-webmail");
    throw new HttpError(
      503,
      "Tidak bisa memverifikasi email ke mail server, coba lagi nanti",
    );
  }
}
