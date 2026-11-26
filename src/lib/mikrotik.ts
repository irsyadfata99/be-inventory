import https from "node:https";
import http from "node:http";
import { env } from "../config/env.js";

export interface DhcpLease {
  address?: string;
  "mac-address"?: string;
  "host-name"?: string;
  status?: string; // "bound" = sedang aktif
  disabled?: string;
}

export interface ArpEntry {
  address?: string;
  "mac-address"?: string;
  complete?: string;
  invalid?: string;
  disabled?: string;
}

/** GET ke RouterOS REST API (v7.1+). Mendukung sertifikat self-signed. */
function get<T>(path: string): Promise<T> {
  const url = new URL(`/rest${path}`, env.MIKROTIK_URL);
  const lib = url.protocol === "https:" ? https : http;
  const auth = Buffer.from(
    `${env.MIKROTIK_USER}:${env.MIKROTIK_PASSWORD}`,
  ).toString("base64");

  return new Promise((resolve, reject) => {
    const req = lib.request(
      url,
      {
        method: "GET",
        headers: { Authorization: `Basic ${auth}`, Accept: "application/json" },
        timeout: 30_000,
        ...(url.protocol === "https:" && {
          rejectUnauthorized: !env.MIKROTIK_INSECURE_TLS,
        }),
      },
      (res) => {
        let body = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => (body += chunk));
        res.on("end", () => {
          if ((res.statusCode ?? 500) >= 400) {
            reject(
              new Error(
                `MikroTik ${path} HTTP ${res.statusCode}: ${body.slice(0, 200)}`,
              ),
            );
            return;
          }
          try {
            resolve(JSON.parse(body) as T);
          } catch {
            reject(new Error(`MikroTik ${path}: respons bukan JSON`));
          }
        });
      },
    );
    req.on("timeout", () =>
      req.destroy(new Error(`MikroTik ${path}: timeout`)),
    );
    req.on("error", reject);
    req.end();
  });
}

// .proplist = hanya ambil kolom yang dipakai, supaya respons lebih ringan & cepat
export const mikrotik = {
  dhcpLeases: () =>
    get<DhcpLease[]>(
      "/ip/dhcp-server/lease?.proplist=address,mac-address,host-name,status,disabled",
    ),
  arp: () =>
    get<ArpEntry[]>(
      "/ip/arp?.proplist=address,mac-address,complete,invalid,disabled",
    ),
};
