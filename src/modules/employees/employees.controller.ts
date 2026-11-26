import type { RequestHandler } from "express";
import { writeAudit } from "../../lib/audit.js";
import {
  createEmployeeSchema,
  employeeIdParam,
  listEmployeesQuery,
  updateEmployeeSchema,
} from "./employees.schema.js";
import * as service from "./employees.service.js";

export const list: RequestHandler = async (req, res) => {
  const q = listEmployeesQuery.parse(req.query);
  res.json({ employees: await service.listEmployees(q) });
};

export const get: RequestHandler = async (req, res) => {
  const { id } = employeeIdParam.parse(req.params);
  res.json({ employee: await service.getEmployee(id) });
};

export const create: RequestHandler = async (req, res) => {
  const input = createEmployeeSchema.parse(req.body);
  const employee = await service.createEmployee(input);
  await writeAudit(req, {
    action: "employee.create",
    entityType: "employee",
    entityId: employee.id,
    metadata: { name: employee.name, email: employee.email },
  });
  res.status(201).json({ employee });
};

export const update: RequestHandler = async (req, res) => {
  const { id } = employeeIdParam.parse(req.params);
  const input = updateEmployeeSchema.parse(req.body);
  const employee = await service.updateEmployee(id, input);
  await writeAudit(req, {
    action: "employee.update",
    entityType: "employee",
    entityId: id,
    metadata: { name: employee.name, changes: input },
  });
  res.json({ employee });
};

export const remove: RequestHandler = async (req, res) => {
  const { id } = employeeIdParam.parse(req.params);
  const deleted = await service.deleteEmployee(id);
  await writeAudit(req, {
    action: "employee.delete",
    entityType: "employee",
    entityId: id,
    metadata: { name: deleted.name },
  });
  res.json({ ok: true });
};
