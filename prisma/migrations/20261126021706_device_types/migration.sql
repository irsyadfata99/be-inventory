-- CreateEnum
CREATE TYPE "DeviceType" AS ENUM ('PC', 'LAPTOP', 'SERVER', 'NETWORK', 'NAS', 'PRINTER', 'OTHER');

-- CreateEnum
CREATE TYPE "MachineSource" AS ENUM ('AGENT', 'EXPORT', 'MANUAL');

-- AlterEnum
ALTER TYPE "ComponentType" ADD VALUE 'BATTERY';

-- AlterTable
ALTER TABLE "machines" ADD COLUMN     "brand" TEXT,
ADD COLUMN     "exportedAt" TIMESTAMP(3),
ADD COLUMN     "location" TEXT,
ADD COLUMN     "model" TEXT,
ADD COLUMN     "serialNumber" TEXT,
ADD COLUMN     "source" "MachineSource" NOT NULL DEFAULT 'AGENT',
ADD COLUMN     "type" "DeviceType" NOT NULL DEFAULT 'PC';

-- CreateIndex
CREATE INDEX "machines_type_idx" ON "machines"("type");
