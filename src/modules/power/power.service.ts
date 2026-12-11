import { CommandStatus, CommandType, MachineSource, MachineStatus } from "../../generated/prisma/client.js";
import { prisma } from "../../lib/prisma.js";
import { HttpError } from "../../lib/http-error.js";

/** Perintah harus diambil agent dalam waktu ini, kalau tidak kedaluwarsa */
const EXPIRE_MS = 5 * 60_000;

export type PowerAction = "shutdown" | "restart" | "cancel";

const TYPE: Record<PowerAction, CommandType> = {
  shutdown: CommandType.SHUTDOWN,
  restart: CommandType.RESTART,
  cancel: CommandType.CANCEL,
};

interface PowerInput {
  action: PowerAction;
  delaySeconds: number;
  message?: string;
}

/**
 * Antrekan perintah daya untuk satu perangkat.
 * - shutdown/restart: batalkan perintah lama yang belum diambil, lalu buat yang baru
 * - cancel: kalau belum diambil -> cukup batalkan di DB; kalau sudah diambil -> kirim CANCEL ke agent
 */
export async function queuePower(machineId: string, input: PowerInput, actorId: string) {
  const m = await prisma.machine.findUnique({
    where: { id: machineId },
    select: { id: true, hostname: true, source: true, status: true },
  });
  if (!m) throw HttpError.notFound("Komputer tidak ditemukan");
  if (m.source !== MachineSource.AGENT) throw HttpError.badRequest(`${m.hostname} tidak memakai agent`);

  const now = new Date();

  if (input.action === "cancel") {
    const pending = await prisma.machineCommand.updateMany({
      where: { machineId, status: CommandStatus.PENDING, type: { not: CommandType.CANCEL } },
      data: { status: CommandStatus.CANCELLED, finishedAt: now },
    });
    // Perintah yang sudah diambil agent dalam beberapa menit terakhir -> perlu shutdown /a
    const sent = await prisma.machineCommand.count({
      where: {
        machineId,
        type: { in: [CommandType.SHUTDOWN, CommandType.RESTART] },
        status: { in: [CommandStatus.SENT, CommandStatus.DONE] },
        sentAt: { gte: new Date(now.getTime() - 10 * 60_000) },
      },
    });
    if (!sent) return { hostname: m.hostname, cancelledPending: pending.count, sentToAgent: false };
  } else {
    if (m.status === MachineStatus.OFFLINE) throw HttpError.badRequest(`${m.hostname} sedang offline`);
    await prisma.machineCommand.updateMany({
      where: { machineId, status: CommandStatus.PENDING },
      data: { status: CommandStatus.CANCELLED, finishedAt: now },
    });
  }

  const cmd = await prisma.machineCommand.create({
    data: {
      machineId,
      type: TYPE[input.action],
      delaySeconds: input.action === "cancel" ? 0 : input.delaySeconds,
      message: input.message,
      createdById: actorId,
      expiresAt: new Date(now.getTime() + EXPIRE_MS),
    },
    select: { id: true, type: true },
  });
  return { hostname: m.hostname, commandId: cmd.id, sentToAgent: true };
}

/** Dipanggil di heartbeat: ambil perintah yang menunggu, tandai SENT */
export async function takePendingCommands(machineId: string) {
  const now = new Date();
  await prisma.machineCommand.updateMany({
    where: { machineId, status: CommandStatus.PENDING, expiresAt: { lt: now } },
    data: { status: CommandStatus.EXPIRED, finishedAt: now },
  });
  const cmds = await prisma.machineCommand.findMany({
    where: { machineId, status: CommandStatus.PENDING },
    orderBy: { createdAt: "asc" },
    select: { id: true, type: true, delaySeconds: true, message: true },
  });
  if (cmds.length) {
    await prisma.machineCommand.updateMany({
      where: { id: { in: cmds.map((c) => c.id) } },
      data: { status: CommandStatus.SENT, sentAt: now },
    });
  }
  return cmds;
}

/** Laporan hasil dari agent */
export async function ackCommand(machineId: string, commandId: string, ok: boolean, error?: string) {
  const { count } = await prisma.machineCommand.updateMany({
    where: { id: commandId, machineId },
    data: { status: ok ? CommandStatus.DONE : CommandStatus.FAILED, error: error ?? null, finishedAt: new Date() },
  });
  if (!count) throw HttpError.notFound("Perintah tidak ditemukan");
}

/** Perintah terakhir (10 menit) untuk ditampilkan di detail perangkat */
export async function recentCommands(machineId: string) {
  return prisma.machineCommand.findMany({
    where: { machineId, createdAt: { gte: new Date(Date.now() - 10 * 60_000) } },
    orderBy: { createdAt: "desc" },
    take: 5,
    select: { id: true, type: true, status: true, delaySeconds: true, error: true, createdAt: true, sentAt: true },
  });
}
