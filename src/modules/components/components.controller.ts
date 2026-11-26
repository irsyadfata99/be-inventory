import type { RequestHandler } from "express";
import { writeAudit } from "../../lib/audit.js";
import {
  componentIdParam,
  createComponentSchema,
  listComponentsQuery,
  updateComponentSchema,
} from "./components.schema.js";
import * as service from "./components.service.js";

export const list: RequestHandler = async (req, res) => {
  const { machineId, includeRemoved } = listComponentsQuery.parse(req.query);
  res.json({
    components: await service.listComponents(machineId, includeRemoved),
  });
};

export const create: RequestHandler = async (req, res) => {
  const input = createComponentSchema.parse(req.body);
  const component = await service.createComponent(input);
  await writeAudit(req, {
    action: "component.add",
    entityType: "machine",
    entityId: component.machineId,
    metadata: {
      componentId: component.id,
      type: component.type,
      model: component.model,
    },
  });
  res.status(201).json({ component });
};

export const update: RequestHandler = async (req, res) => {
  const { id } = componentIdParam.parse(req.params);
  const input = updateComponentSchema.parse(req.body);
  const component = await service.updateComponent(id, input);
  await writeAudit(req, {
    action: "component.update",
    entityType: "machine",
    entityId: component.machineId,
    metadata: { componentId: id, changes: input },
  });
  res.json({ component });
};

export const remove: RequestHandler = async (req, res) => {
  const { id } = componentIdParam.parse(req.params);
  const component = await service.removeComponent(id);
  await writeAudit(req, {
    action: "component.remove",
    entityType: "machine",
    entityId: component.machineId,
    metadata: { componentId: id, type: component.type, model: component.model },
  });
  res.json({ ok: true });
};
