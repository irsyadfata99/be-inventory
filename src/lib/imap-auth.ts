import { ImapFlow } from "imapflow";
import { env } from "../config/env.js";
import { HttpError } from "./http-error.js";

/**
 * Verifikasi email + password ke mail server lewat IMAP.
 * true = valid, false = password salah. Error koneksi -> 503.
 */
export async function verifyImapCredentials(
  email: string,
  password: string,
): Promise<boolean> {
  const client = new ImapFlow({
    host: env.IMAP_HOST,
    port: env.IMAP_PORT,
    secure: env.IMAP_SECURE,
    auth: { user: email, pass: password },
    logger: false,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
  });

  try {
    await client.connect();
    await client.logout();
    return true;
  } catch (err: unknown) {
    const e = err as {
      authenticationFailed?: boolean;
      responseStatus?: string;
    };
    if (e.authenticationFailed || e.responseStatus === "NO") return false;
    throw new HttpError(
      503,
      "Mail server tidak dapat dihubungi, coba lagi nanti",
    );
  } finally {
    client.close();
  }
}
