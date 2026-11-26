import type { RequestHandler } from "express";
import { writeAudit } from "../../lib/audit.js";
import {
  masterBodySchema,
  masterItemParam,
  masterTypeParam,
} from "./master.schema.js";
import * as service from "./master.service.js";

export const list: RequestHandler = async (req, res) => {
  const { type } = masterTypeParam.parse(req.params);
  res.json({ items: await service.list(type) });
};

export const create: RequestHandler = async (req, res) => {
  const { type } = masterTypeParam.parse(req.params);
  const body = masterBodySchema.parse(req.body);
  const item = await service.create(type, body);
  await writeAudit(req, {
    action: `master.${type}.create`,
    entityType: type,
    entityId: item.id,
    metadata: { name: item.name },
  });
  res.status(201).json({ item });
};

export const update: RequestHandler = async (req, res) => {
  const { type, id } = masterItemParam.parse(req.params);
  const body = masterBodySchema.parse(req.body);
  const item = await service.update(type, id, body);
  await writeAudit(req, {
    action: `master.${type}.update`,
    entityType: type,
    entityId: id,
    metadata: { name: item.name },
  });
  res.json({ item });
};

export const remove: RequestHandler = async (req, res) => {
  const { type, id } = masterItemParam.parse(req.params);
  const item = await service.remove(type, id);
  await writeAudit(req, {
    action: `master.${type}.delete`,
    entityType: type,
    entityId: id,
    metadata: { name: item.name },
  });
  res.json({ ok: true });
};
