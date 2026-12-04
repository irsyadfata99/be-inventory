import type { RequestHandler } from "express";
import { writeAudit } from "../../lib/audit.js";
import { exportFileSchema } from "../agent/agent.schema.js";
import * as agentService from "../agent/agent.service.js";
import {
  assignSchema,
  createMachineSchema,
  listMachinesQuery,
  machineIdParam,
  metricsQuery,
  updateMachineSchema,
} from "./machines.schema.js";
import * as service from "./machines.service.js";

export const list: RequestHandler = async (req, res) => {
  const q = listMachinesQuery.parse(req.query);
  res.json({ machines: await service.listMachines(q) });
};

export const get: RequestHandler = async (req, res) => {
  const { id } = machineIdParam.parse(req.params);
  res.json({ machine: await service.getMachine(id) });
};

export const metrics: RequestHandler = async (req, res) => {
  const { id } = machineIdParam.parse(req.params);
  const { hours } = metricsQuery.parse(req.query);
  res.json({ metrics: await service.getMetrics(id, hours) });
};

export const create: RequestHandler = async (req, res) => {
  const input = createMachineSchema.parse(req.body);
  const machine = await service.createMachine(input);
  await writeAudit(req, {
    action: "machine.create",
    entityType: "machine",
    entityId: machine.id,
    metadata: { hostname: machine.hostname, type: machine.type },
  });
  res.status(201).json({ machine });
};

/** Upload file export agent (PC tanpa jaringan) */
export const importExport: RequestHandler = async (req, res) => {
  const input = exportFileSchema.parse(req.body);
  const result = await agentService.importExport(input);
  await writeAudit(req, {
    action: result.isNew ? "machine.import" : "machine.reimport",
    entityType: "machine",
    entityId: result.machineId,
    metadata: {
      hostname: input.hostname,
      exportedAt: input.exportedAt,
      ...(!result.isFirstReport && { added: result.added, removed: result.removed }),
    },
  });
  res.status(result.isNew ? 201 : 200).json({
    machineId: result.machineId,
    added: result.added.length,
    removed: result.removed.length,
  });
};

export const update: RequestHandler = async (req, res) => {
  const { id } = machineIdParam.parse(req.params);
  const input = updateMachineSchema.parse(req.body);
  const machine = await service.updateMachine(id, input);
  // Jangan pernah simpan password ke audit log
  const { avicaPassword, ...changes } = input;
  await writeAudit(req, {
    action: "machine.update",
    entityType: "machine",
    entityId: id,
    metadata: {
      hostname: machine.hostname,
      changes: { ...changes, ...(avicaPassword !== undefined && { avicaPassword: avicaPassword ? "(changed)" : "(removed)" }) },
    },
  });
  res.json({ machine });
};

export const assign: RequestHandler = async (req, res) => {
  const { id } = machineIdParam.parse(req.params);
  const { employeeId } = assignSchema.parse(req.body);
  const result = await service.assignMachine(id, employeeId, req.user!.id);
  await writeAudit(req, {
    action: "machine.assign",
    entityType: "machine",
    entityId: id,
    metadata: { hostname: result.machine.hostname, employee: result.employee.name },
  });
  res.json({ ok: true });
};

export const unassign: RequestHandler = async (req, res) => {
  const { id } = machineIdParam.parse(req.params);
  const machine = await service.unassignMachine(id);
  await writeAudit(req, {
    action: "machine.unassign",
    entityType: "machine",
    entityId: id,
    metadata: { hostname: machine.hostname },
  });
  res.json({ ok: true });
};

export const regenerateToken: RequestHandler = async (req, res) => {
  const { id } = machineIdParam.parse(req.params);
  const machine = await service.regeneratePublicToken(id);
  await writeAudit(req, {
    action: "machine.regenerate-token",
    entityType: "machine",
    entityId: id,
    metadata: { hostname: machine.hostname, assetTag: machine.assetTag },
  });
  res.json({ machine });
};

export const revealAvica: RequestHandler = async (req, res) => {
  const { id } = machineIdParam.parse(req.params);
  const result = await service.revealAvicaPassword(id);
  await writeAudit(req, {
    action: "machine.reveal-avica",
    entityType: "machine",
    entityId: id,
    metadata: { hostname: result.hostname },
  });
  res.set("Cache-Control", "no-store");
  res.json({ avicaId: result.avicaId, password: result.password });
};

export const wake: RequestHandler = async (req, res) => {
  const { id } = machineIdParam.parse(req.params);
  const result = await service.wakeMachine(id);
  await writeAudit(req, { action: "machine.wake", entityType: "machine", entityId: id, metadata: result });
  res.json({ ok: true, ...result });
};

export const wakeAll: RequestHandler = async (req, res) => {
  const result = await service.wakeAllOffline();
  await writeAudit(req, {
    action: "machine.wake-all",
    entityType: "machine",
    metadata: { woken: result.woken, failed: result.failed },
  });
  res.json(result);
};

export const remove: RequestHandler = async (req, res) => {
  const { id } = machineIdParam.parse(req.params);
  const machine = await service.deleteMachine(id);
  await writeAudit(req, {
    action: "machine.delete",
    entityType: "machine",
    entityId: id,
    metadata: { hostname: machine.hostname },
  });
  res.json({ ok: true });
};
