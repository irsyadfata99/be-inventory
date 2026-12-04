import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  // App
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  PORT: z.coerce.number().int().positive().default(4100),
  CORS_ORIGIN: z.string().min(1),
  // Jumlah proxy di depan backend (VPS Nginx -> Nginx frontend -> backend = 2)
  TRUST_PROXY: z.coerce.number().int().min(0).default(1),
  // Alamat web publik untuk link QR stiker, contoh https://inventory.motioneggstudios.com
  PUBLIC_BASE_URL: z.url().default("http://localhost:5173"),

  // Database
  DATABASE_URL: z.string().min(1),

  // Auth
  JWT_SECRET: z.string().min(32, "JWT_SECRET minimal 32 karakter"),
  JWT_EXPIRES_IN: z.string().default("8h"),
  COOKIE_SECURE: z.stringbool().default(false),
  ALLOWED_EMAIL_DOMAIN: z.string().min(1),
  IMAP_HOST: z.string().min(1),
  IMAP_PORT: z.coerce.number().int().positive().default(993),
  IMAP_SECURE: z.stringbool().default(true),

  // MikroTik
  MIKROTIK_ENABLED: z.stringbool().default(true),
  MIKROTIK_URL: z.url(),
  MIKROTIK_USER: z.string().min(1),
  MIKROTIK_PASSWORD: z.string().min(1),
  MIKROTIK_INSECURE_TLS: z.stringbool().default(false),
  MIKROTIK_SYNC_CRON: z.string().default("* * * * *"),
  // Subnet LAN kantor, pisahkan koma. Kosong = semua IP disimpan.
  // Interface LAN di MikroTik untuk Wake-on-LAN (mis. bridge-lan / DATA_10G_01). Kosong = WOL nonaktif.
  MIKROTIK_WOL_INTERFACE: z.string().default(""),
  MIKROTIK_LAN_SUBNETS: z
    .string()
    .default("")
    .transform((v) => v.split(",").map((x) => x.trim()).filter(Boolean)),

  // be-webmail
  WEBMAIL_API_URL: z.url(),
  WEBMAIL_API_KEY: z.string().min(1),
  WEBMAIL_VALIDATE_EMAIL: z.stringbool().default(false),

  // Agent
  // Kunci enkripsi password remote (Avica): 64 karakter hex (32 byte)
  REMOTE_SECRET_KEY: z.string().regex(/^[0-9a-f]{64}$/i, "REMOTE_SECRET_KEY harus 64 karakter hex"),
  AGENT_ENROLL_KEY: z.string().min(32, "AGENT_ENROLL_KEY minimal 32 karakter"),
  AGENT_HEARTBEAT_SECONDS: z.coerce.number().int().positive().default(30),
  OFFLINE_AFTER_SECONDS: z.coerce.number().int().positive().default(120),
  MANUAL_OFFLINE_AFTER_SECONDS: z.coerce.number().int().positive().default(300),
  METRICS_RETENTION_DAYS: z.coerce.number().int().positive().default(7),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error("Konfigurasi .env tidak valid:");
  console.error(z.prettifyError(parsed.error));
  process.exit(1);
}

export const env = parsed.data;
export const isProd = env.NODE_ENV === "production";
