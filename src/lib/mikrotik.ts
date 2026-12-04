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
  interface?: string;
  complete?: string;
  invalid?: string;
  disabled?: string;
}

/** Request ke RouterOS REST API (v7.1+). Mendukung sertifikat self-signed. */
function request<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
  const url = new URL(`/rest${path}`, env.MIKROTIK_URL);
  const lib = url.protocol === "https:" ? https : http;
  const auth = Buffer.from(`${env.MIKROTIK_USER}:${env.MIKROTIK_PASSWORD}`).toString("base64");
  const payload = body !== undefined ? JSON.stringify(body) : undefined;

  return new Promise((resolve, reject) => {
    const req = lib.request(
      url,
      {
        method,
        headers: {
          Authorization: `Basic ${auth}`,
          Accept: "application/json",
          ...(payload && { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(payload) }),
        },
        timeout: 30_000,
        ...(url.protocol === "https:" && { rejectUnauthorized: !env.MIKROTIK_INSECURE_TLS }),
      },
      (res) => {
        let data = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => (data += chunk));
        res.on("end", () => {
          if ((res.statusCode ?? 500) >= 400) {
            reject(new Error(`MikroTik ${path} HTTP ${res.statusCode}: ${data.slice(0, 200)}`));
            return;
          }
          try {
            resolve((data ? JSON.parse(data) : null) as T);
          } catch {
            reject(new Error(`MikroTik ${path}: respons bukan JSON`));
          }
        });
      },
    );
    req.on("timeout", () => req.destroy(new Error(`MikroTik ${path}: timeout`)));
    req.on("error", reject);
    if (payload) req.write(payload);
    req.end();
  });
}

// .proplist = hanya ambil kolom yang dipakai, supaya respons lebih ringan & cepat
export const mikrotik = {
  dhcpLeases: () =>
    request<DhcpLease[]>("GET", "/ip/dhcp-server/lease?.proplist=address,mac-address,host-name,status,disabled"),
  arp: () => request<ArpEntry[]>("GET", "/ip/arp?.proplist=address,mac-address,interface,complete,invalid,disabled"),
  /** Kirim magic packet Wake-on-LAN lewat interface LAN MikroTik (/tool wol) */
  wol: (mac: string, iface: string) => request<unknown>("POST", "/tool/wol", { mac, interface: iface }),
};
