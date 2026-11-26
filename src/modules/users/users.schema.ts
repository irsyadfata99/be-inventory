import { z } from "zod";
import { Role } from "../../generated/prisma/client.js";

export const userIdParam = z.object({ id: z.uuid("ID tidak valid") });

export const createUserSchema = z.object({
  email: z.email("Format email tidak valid").trim().toLowerCase(),
  name: z.string().trim().min(1, "Nama wajib diisi").max(100),
  role: z.enum(Role),
});

export const updateUserSchema = z
  .object({
    name: z.string().trim().min(1).max(100).optional(),
    role: z.enum(Role).optional(),
    isActive: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, {
    message: "Tidak ada data yang diubah",
  });

export const listUsersQuery = z.object({
  search: z.string().trim().optional(),
  role: z.enum(Role).optional(),
  isActive: z.stringbool().optional(),
});

export type CreateUserInput = z.infer<typeof createUserSchema>;
export type UpdateUserInput = z.infer<typeof updateUserSchema>;
export type ListUsersQuery = z.infer<typeof listUsersQuery>;
