-- CreateEnum
CREATE TYPE "CommandType" AS ENUM ('SHUTDOWN', 'RESTART', 'CANCEL');

-- CreateEnum
CREATE TYPE "CommandStatus" AS ENUM ('PENDING', 'SENT', 'DONE', 'FAILED', 'CANCELLED', 'EXPIRED');

-- CreateTable
CREATE TABLE "machine_commands" (
    "id" TEXT NOT NULL,
    "machineId" TEXT NOT NULL,
    "type" "CommandType" NOT NULL,
    "status" "CommandStatus" NOT NULL DEFAULT 'PENDING',
    "delaySeconds" INTEGER NOT NULL DEFAULT 60,
    "message" TEXT,
    "error" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "sentAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "machine_commands_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "machine_commands_machineId_status_idx" ON "machine_commands"("machineId", "status");

-- AddForeignKey
ALTER TABLE "machine_commands" ADD CONSTRAINT "machine_commands_machineId_fkey" FOREIGN KEY ("machineId") REFERENCES "machines"("id") ON DELETE CASCADE ON UPDATE CASCADE;
