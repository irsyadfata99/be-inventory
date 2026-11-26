/*
  Warnings:

  - A unique constraint covering the columns `[assetTag]` on the table `machines` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[publicToken]` on the table `machines` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE "machines" ADD COLUMN     "assetTag" TEXT,
ADD COLUMN     "publicToken" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "machines_assetTag_key" ON "machines"("assetTag");

-- CreateIndex
CREATE UNIQUE INDEX "machines_publicToken_key" ON "machines"("publicToken");
