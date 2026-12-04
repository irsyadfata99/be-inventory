import { env } from "../../config/env.js";
import { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../lib/prisma.js";
import { HttpError } from "../../lib/http-error.js";
import { listMailboxes, mailboxStatus } from "../../lib/webmail.js";
import type { CreateEmployeeInput, ListEmployeesQuery, UpdateEmployeeInput } from "./employees.schema.js";

const ref = { select: { id: true, name: true } } as const;

const employeeInclude = {
  group: ref,
  position: ref,
  level: ref,
  departments: { select: { id: true, name: true }, orderBy: { name: "asc" } },
  // komputer aktif (penugasan yang belum selesai)
  assignments: {
    where: { endedAt: null },
    select: {
      id: true,
      startedAt: true,
      machine: { select: { id: true, hostname: true, ipAddress: true, status: true, avicaId: true } },
    },
  },
} satisfies Prisma.EmployeeInclude;

export async function listEmployees(q: ListEmployeesQuery) {
  return prisma.employee.findMany({
    where: {
      isActive: q.isActive,
      groupId: q.groupId,
      positionId: q.positionId,
      levelId: q.levelId,
      ...(q.departmentId && { departments: { some: { id: q.departmentId } } }),
      ...(q.search && {
        OR: [
          { name: { contains: q.search, mode: "insensitive" } },
          { email: { contains: q.search, mode: "insensitive" } },
        ],
      }),
    },
    include: employeeInclude,
    orderBy: { name: "asc" },
  });
}

export async function getEmployee(id: string) {
  const employee = await prisma.employee.findUnique({
    where: { id },
    include: {
      ...employeeInclude,
      // riwayat lengkap pemakaian komputer
      assignments: {
        select: {
          id: true,
          startedAt: true,
          endedAt: true,
          machine: { select: { id: true, hostname: true, ipAddress: true, status: true, avicaId: true } },
        },
        orderBy: { startedAt: "desc" },
      },
    },
  });
  if (!employee) throw HttpError.notFound("Karyawan tidak ditemukan");
  return employee;
}

async function validateEmail(email: string | null | undefined, excludeId?: string) {
  if (!email) return;
  if (!email.endsWith(`@${env.ALLOWED_EMAIL_DOMAIN}`)) {
    throw HttpError.badRequest(`Email harus @${env.ALLOWED_EMAIL_DOMAIN}`);
  }
  const taken = await prisma.employee.findFirst({
    where: { email, ...(excludeId && { id: { not: excludeId } }) },
    select: { name: true },
  });
  if (taken) throw HttpError.conflict(`Email sudah dipakai oleh ${taken.name}`);
  const status = await mailboxStatus(email);
  if (status === "missing") throw HttpError.badRequest("Mailbox ini tidak ditemukan di mail server");
  if (status === "disabled") throw HttpError.badRequest("Mailbox ini sedang dinonaktifkan di mail server");
}

function toData(input: UpdateEmployeeInput) {
  const { departmentIds: _d, joinDate, ...rest } = input;
  return {
    ...rest,
    ...(joinDate !== undefined && { joinDate: joinDate ? new Date(joinDate) : null }),
  };
}

export async function createEmployee(input: CreateEmployeeInput) {
  await validateEmail(input.email);
  return prisma.employee.create({
    data: {
      ...toData(input),
      name: input.name,
      departments: input.departmentIds?.length
        ? { connect: input.departmentIds.map((id) => ({ id })) }
        : undefined,
    } as Prisma.EmployeeUncheckedCreateInput,
    include: employeeInclude,
  });
}

export async function updateEmployee(id: string, input: UpdateEmployeeInput) {
  const current = await prisma.employee.findUnique({ where: { id }, select: { id: true, email: true } });
  if (!current) throw HttpError.notFound("Karyawan tidak ditemukan");
  if (input.email && input.email !== current.email) await validateEmail(input.email, id);

  return prisma.employee.update({
    where: { id },
    data: {
      ...toData(input),
      ...(input.departmentIds && { departments: { set: input.departmentIds.map((d) => ({ id: d })) } }),
    } as Prisma.EmployeeUncheckedUpdateInput,
    include: employeeInclude,
  });
}

export async function deleteEmployee(id: string) {
  const employee = await prisma.employee.findUnique({
    where: { id },
    select: { id: true, name: true, _count: { select: { assignments: true } } },
  });
  if (!employee) throw HttpError.notFound("Karyawan tidak ditemukan");
  if (employee._count.assignments > 0) {
    throw HttpError.conflict("Karyawan punya riwayat pemakaian komputer, nonaktifkan saja (isActive=false)");
  }
  await prisma.employee.delete({ where: { id } });
  return employee;
}

/** Daftar mailbox untuk dropdown form karyawan, ditandai sudah dipakai siapa */
export async function listMailboxOptions() {
  const [mailboxes, used] = await Promise.all([
    listMailboxes(),
    prisma.employee.findMany({ where: { email: { not: null } }, select: { id: true, name: true, email: true } }),
  ]);
  const byEmail = new Map(used.map((e) => [e.email!, { id: e.id, name: e.name }]));
  return mailboxes.map((m) => ({ ...m, employee: byEmail.get(m.email) ?? null }));
}
