import type { RequestHandler } from "express";
import { writeAudit } from "../../lib/audit.js";
import {
  createUserSchema,
  listUsersQuery,
  updateUserSchema,
  userIdParam,
} from "./users.schema.js";
import * as service from "./users.service.js";

export const list: RequestHandler = async (req, res) => {
  const q = listUsersQuery.parse(req.query);
  res.json({ users: await service.listUsers(q) });
};

export const get: RequestHandler = async (req, res) => {
  const { id } = userIdParam.parse(req.params);
  res.json({ user: await service.getUser(id) });
};

export const create: RequestHandler = async (req, res) => {
  const input = createUserSchema.parse(req.body);
  const user = await service.createUser(req.user!, input);
  await writeAudit(req, {
    action: "user.create",
    entityType: "user",
    entityId: user.id,
    metadata: { email: user.email, role: user.role },
  });
  res.status(201).json({ user });
};

export const update: RequestHandler = async (req, res) => {
  const { id } = userIdParam.parse(req.params);
  const input = updateUserSchema.parse(req.body);
  const user = await service.updateUser(req.user!, id, input);
  await writeAudit(req, {
    action: "user.update",
    entityType: "user",
    entityId: user.id,
    metadata: { email: user.email, changes: input },
  });
  res.json({ user });
};

export const remove: RequestHandler = async (req, res) => {
  const { id } = userIdParam.parse(req.params);
  const deleted = await service.deleteUser(req.user!, id);
  await writeAudit(req, {
    action: "user.delete",
    entityType: "user",
    entityId: deleted.id,
    metadata: { email: deleted.email, role: deleted.role },
  });
  res.json({ ok: true });
};
