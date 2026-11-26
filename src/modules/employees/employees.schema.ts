import { z } from "zod";

const optionalId = z.uuid("ID tidak valid").nullable().optional();

export const employeeIdParam = z.object({ id: z.uuid("ID tidak valid") });

const employeeBase = z.object({
  name: z.string().trim().min(1, "Nama wajib diisi").max(100),
  email: z
    .email("Format email tidak valid")
    .trim()
    .toLowerCase()
    .nullable()
    .optional(),
  groupId: optionalId,
  positionId: optionalId,
  levelId: optionalId,
  departmentIds: z.array(z.uuid("ID dept tidak valid")).max(20).optional(),
  joinDate: z.iso.date("Format tanggal YYYY-MM-DD").nullable().optional(),
  isActive: z.boolean().optional(),
});

export const createEmployeeSchema = employeeBase;

export const updateEmployeeSchema = employeeBase
  .partial()
  .refine((v) => Object.keys(v).length > 0, {
    message: "Tidak ada data yang diubah",
  });

export const listEmployeesQuery = z.object({
  search: z.string().trim().optional(),
  groupId: z.uuid().optional(),
  positionId: z.uuid().optional(),
  levelId: z.uuid().optional(),
  departmentId: z.uuid().optional(),
  isActive: z.stringbool().optional(),
});

export type CreateEmployeeInput = z.infer<typeof createEmployeeSchema>;
export type UpdateEmployeeInput = z.infer<typeof updateEmployeeSchema>;
export type ListEmployeesQuery = z.infer<typeof listEmployeesQuery>;
