import { Router } from "express";
import { z } from "zod";
import { Role } from "../../generated/prisma/client.js";
import { requireAuth, requireRole } from "../../middleware/auth.js";
import { writeAudit } from "../../lib/audit.js";
import * as service from "./power.service.js";

const idParam = z.object({ id: z.uuid("ID tidak valid") });
const powerBody = z.object({
  action: z.enum(["shutdown", "restart", "cancel"]),
  delaySeconds: z.coerce.number().int().min(0).max(3600).default(60),
  message: z.string().trim().max(200).optional(),
});
const bulkBody = powerBody.extend({ ids: z.array(z.uuid()).min(1).max(200) });

/** /api/machines/... (shutdown, restart, batal) */
export const powerRoutes = Router();
// Middleware per route (bukan router.use) supaya tidak ikut memblokir route /api/machines lain
const guard = [requireAuth, requireRole(Role.SUPERADMIN, Role.ADMIN, Role.IT_SUPPORT)];

powerRoutes.post("/power-bulk", ...guard, async (req, res) => {
  const { ids, ...input } = bulkBody.parse(req.body);
  const results = await Promise.allSettled(ids.map((id) => service.queuePower(id, input, req.user!.id)));
  const ok: string[] = [];
  const failed: { id: string; error: string }[] = [];
  results.forEach((r, i) =>
    r.status === "fulfilled" ? ok.push(r.value.hostname) : failed.push({ id: ids[i]!, error: (r.reason as Error).message }),
  );
  await writeAudit(req, { action: `machine.power-${input.action}`, entityType: "machine", metadata: { bulk: true, ok, failed } });
  res.json({ ok, failed });
});

powerRoutes.get("/:id/power", ...guard, async (req, res) => {
  const { id } = idParam.parse(req.params);
  res.json({ commands: await service.recentCommands(id) });
});

powerRoutes.post("/:id/power", ...guard, async (req, res) => {
  const { id } = idParam.parse(req.params);
  const input = powerBody.parse(req.body);
  const result = await service.queuePower(id, input, req.user!.id);
  await writeAudit(req, {
    action: `machine.power-${input.action}`,
    entityType: "machine",
    entityId: id,
    metadata: { hostname: result.hostname, delaySeconds: input.delaySeconds },
  });
  res.json(result);
});
