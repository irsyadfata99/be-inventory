import type { RequestHandler } from "express";
import { writeAudit } from "../../lib/audit.js";
import { broadcast } from "../../lib/sse.js";
import { heartbeatSchema, inventorySchema, registerSchema } from "./agent.schema.js";
import * as service from "./agent.service.js";
import * as power from "../power/power.service.js";
import { z } from "zod";

export const register: RequestHandler = async (req, res) => {
  const input = registerSchema.parse(req.body);
  const result = await service.register(input);
  await writeAudit(req, {
    action: result.isNew ? "agent.register" : "agent.reregister",
    entityType: "machine",
    entityId: result.machineId,
    metadata: { hostname: input.hostname, agentVersion: input.agentVersion },
  });
  res.status(result.isNew ? 201 : 200).json({
    machineId: result.machineId,
    token: result.token,
    heartbeatSeconds: result.heartbeatSeconds,
  });
};

export const heartbeat: RequestHandler = async (req, res) => {
  const input = heartbeatSchema.parse(req.body);
  const { machine, metric } = await service.heartbeat(req.agentMachine!.id, input);
  broadcast("machine.update", {
    ...machine,
    metric: { cpuPercent: metric.cpuPercent, ramPercent: metric.ramPercent, gpuPercent: metric.gpuPercent ?? null },
  });
  // Perintah daya (shutdown/restart/batal) ikut dikirim di respons heartbeat
  const commands = await power.takePendingCommands(req.agentMachine!.id);
  res.json({ ok: true, commands });
};

const ackBody = z.object({ ok: z.boolean(), error: z.string().max(500).optional() });

export const ackCommand: RequestHandler = async (req, res) => {
  const { id } = z.object({ id: z.uuid() }).parse(req.params);
  const { ok, error } = ackBody.parse(req.body);
  await power.ackCommand(req.agentMachine!.id, id, ok, error);
  res.json({ ok: true });
};

export const inventory: RequestHandler = async (req, res) => {
  const input = inventorySchema.parse(req.body);
  const machine = req.agentMachine!;
  const result = await service.syncInventory(machine.id, input);

  // Catat perubahan hardware (kecuali laporan pertama)
  if (!result.isFirstReport && (result.added.length || result.removed.length)) {
    broadcast("component.changed", { machineId: machine.id, added: result.added, removed: result.removed });
    await writeAudit(req, {
      action: "component.changed",
      entityType: "machine",
      entityId: machine.id,
      metadata: { hostname: input.hostname, added: result.added, removed: result.removed },
    });
  }
  res.json({ ok: true, added: result.added.length, removed: result.removed.length });
};
