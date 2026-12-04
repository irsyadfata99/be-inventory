import { env } from "../config/env.js";
import { HttpError } from "./http-error.js";
import { logger } from "./logger.js";

export interface Mailbox {
  email: string;
  disabled: boolean;
}

// Cache singkat supaya form karyawan tidak memanggil be-webmail terus-menerus
const CACHE_MS = 60_000;
let cache: { at: number; accounts: Mailbox[] } | null = null;

/** Daftar mailbox dari be-webmail (GET /api/integrations/accounts, Bearer API key) */
export async function listMailboxes(force = false): Promise<Mailbox[]> {
  if (!force && cache && Date.now() - cache.at < CACHE_MS) return cache.accounts;

  const url = new URL("/api/integrations/accounts", env.WEBMAIL_API_URL);
  let res: Response;
  try {
    res = await fetch(url, {
      headers: { Authorization: `Bearer ${env.WEBMAIL_API_KEY}` },
      signal: AbortSignal.timeout(8_000),
    });
  } catch (err) {
    logger.error({ err }, "be-webmail tidak bisa dihubungi");
    throw new HttpError(503, "Mail server tidak dapat dihubungi, coba lagi nanti");
  }
  if (!res.ok) {
    logger.error({ status: res.status }, "be-webmail menolak permintaan daftar akun");
    throw new HttpError(502, "Gagal mengambil daftar email dari mail server");
  }

  const data = (await res.json()) as { accounts?: Mailbox[] };
  const accounts = (data.accounts ?? []).map((a) => ({ email: a.email.toLowerCase(), disabled: !!a.disabled }));
  cache = { at: Date.now(), accounts };
  return accounts;
}

export type MailboxStatus = "active" | "disabled" | "missing";

/** Status mailbox. Kalau WEBMAIL_VALIDATE_EMAIL=false selalu "active" (lewati pengecekan). */
export async function mailboxStatus(email: string): Promise<MailboxStatus> {
  if (!env.WEBMAIL_VALIDATE_EMAIL) return "active";
  const found = (await listMailboxes()).find((a) => a.email === email.toLowerCase());
  if (!found) return "missing";
  return found.disabled ? "disabled" : "active";
}
