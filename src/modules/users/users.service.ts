import { env } from "../../config/env.js";
import { Prisma, Role } from "../../generated/prisma/client.js";
import { prisma } from "../../lib/prisma.js";
import { HttpError } from "../../lib/http-error.js";
import type { AuthUser } from "../../types/express.js";
import type {
  CreateUserInput,
  ListUsersQuery,
  UpdateUserInput,
} from "./users.schema.js";

const userSelect = {
  id: true,
  email: true,
  name: true,
  role: true,
  isActive: true,
  lastLoginAt: true,
  createdAt: true,
  createdBy: { select: { id: true, name: true } },
} satisfies Prisma.UserSelect;

/** Role yang boleh dikelola oleh actor */
function manageableRoles(actor: AuthUser): Role[] {
  if (actor.role === Role.SUPERADMIN) return Object.values(Role);
  if (actor.role === Role.ADMIN) return [Role.SPV, Role.IT_SUPPORT];
  return [];
}

function assertCanManage(actor: AuthUser, targetRole: Role) {
  if (!manageableRoles(actor).includes(targetRole)) {
    throw HttpError.forbidden(
      "Anda tidak berhak mengelola akun dengan role ini",
    );
  }
}

export async function listUsers(q: ListUsersQuery) {
  return prisma.user.findMany({
    where: {
      role: q.role,
      isActive: q.isActive,
      ...(q.search && {
        OR: [
          { email: { contains: q.search, mode: "insensitive" } },
          { name: { contains: q.search, mode: "insensitive" } },
        ],
      }),
    },
    select: userSelect,
    orderBy: [{ role: "asc" }, { name: "asc" }],
  });
}

export async function getUser(id: string) {
  const user = await prisma.user.findUnique({
    where: { id },
    select: userSelect,
  });
  if (!user) throw HttpError.notFound("User tidak ditemukan");
  return user;
}

export async function createUser(actor: AuthUser, input: CreateUserInput) {
  if (!input.email.endsWith(`@${env.ALLOWED_EMAIL_DOMAIN}`)) {
    throw HttpError.badRequest(`Email harus @${env.ALLOWED_EMAIL_DOMAIN}`);
  }
  assertCanManage(actor, input.role);

  const exists = await prisma.user.findUnique({
    where: { email: input.email },
  });
  if (exists) throw HttpError.conflict("Email ini sudah terdaftar");

  return prisma.user.create({
    data: { ...input, createdById: actor.id },
    select: userSelect,
  });
}

export async function updateUser(
  actor: AuthUser,
  id: string,
  input: UpdateUserInput,
) {
  const target = await prisma.user.findUnique({ where: { id } });
  if (!target) throw HttpError.notFound("User tidak ditemukan");

  if (
    target.id === actor.id &&
    (input.role !== undefined || input.isActive !== undefined)
  ) {
    throw HttpError.badRequest(
      "Tidak bisa mengubah role atau status akun sendiri",
    );
  }
  if (target.id !== actor.id) assertCanManage(actor, target.role);
  if (input.role) assertCanManage(actor, input.role);

  // Jangan sampai tidak ada Superadmin aktif yang tersisa
  const losingSuperadmin =
    target.role === Role.SUPERADMIN &&
    ((input.role && input.role !== Role.SUPERADMIN) ||
      input.isActive === false);
  if (losingSuperadmin) await assertAnotherActiveSuperadmin(target.id);

  return prisma.user.update({ where: { id }, data: input, select: userSelect });
}

export async function deleteUser(actor: AuthUser, id: string) {
  const target = await prisma.user.findUnique({ where: { id } });
  if (!target) throw HttpError.notFound("User tidak ditemukan");
  if (target.id === actor.id)
    throw HttpError.badRequest("Tidak bisa menghapus akun sendiri");

  assertCanManage(actor, target.role);
  if (target.role === Role.SUPERADMIN)
    await assertAnotherActiveSuperadmin(target.id);

  await prisma.user.delete({ where: { id } });
  return { id: target.id, email: target.email, role: target.role };
}

async function assertAnotherActiveSuperadmin(excludeId: string) {
  const count = await prisma.user.count({
    where: { role: Role.SUPERADMIN, isActive: true, id: { not: excludeId } },
  });
  if (count === 0)
    throw HttpError.badRequest("Harus ada minimal satu Superadmin aktif");
}
