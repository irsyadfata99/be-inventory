/** Utilitas jaringan kecil (IPv4 & MAC) */

function ipToInt(ip: string): number | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  let n = 0;
  for (const p of parts) {
    const v = Number(p);
    if (!Number.isInteger(v) || v < 0 || v > 255) return null;
    n = n * 256 + v;
  }
  return n;
}

/** Apakah ip berada di salah satu CIDR, contoh "18.18.18.0/24". Daftar kosong = selalu true. */
export function inSubnets(ip: string, cidrs: string[]): boolean {
  if (cidrs.length === 0) return true;
  const addr = ipToInt(ip);
  if (addr === null) return false;

  return cidrs.some((cidr) => {
    const [base, bitsStr] = cidr.split("/");
    const net = ipToInt(base ?? "");
    const bits = Number(bitsStr ?? 32);
    if (net === null || !Number.isInteger(bits) || bits < 0 || bits > 32)
      return false;
    const size = 2 ** (32 - bits);
    return Math.floor(addr / size) === Math.floor(net / size);
  });
}

/**
 * MAC acak (locally administered): bit kedua octet pertama = 1.
 * Dipakai HP/laptop modern untuk privasi WiFi (contoh: x2:, x6:, xA:, xE:).
 */
export function isRandomMac(mac: string): boolean {
  const first = parseInt(mac.slice(0, 2), 16);
  return !Number.isNaN(first) && (first & 0x02) === 0x02;
}
