import type { RequestHandler, Response } from "express";
import { logger } from "./logger.js";

/**
 * Server-Sent Events: dorong update realtime ke browser.
 * Event: machine.update, machine.status, network.sync, component.changed
 */
const clients = new Set<Response>();

export const sseHandler: RequestHandler = (req, res) => {
  res.set({
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no", // supaya Nginx tidak menahan stream
  });
  res.flushHeaders();
  res.write("retry: 5000\n\n");

  clients.add(res);
  const ping = setInterval(() => res.write(": ping\n\n"), 25_000);

  req.on("close", () => {
    clearInterval(ping);
    clients.delete(res);
  });
};

export function broadcast(event: string, data: unknown): void {
  if (clients.size === 0) return;
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of clients) {
    try {
      res.write(payload);
    } catch (err) {
      logger.warn({ err }, "Gagal kirim SSE, client dilepas");
      clients.delete(res);
    }
  }
}

export function sseClientCount(): number {
  return clients.size;
}
