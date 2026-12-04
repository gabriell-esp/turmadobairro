-- CreateEnum
CREATE TYPE "LogoPlacement" AS ENUM ('BACK', 'FRONT', 'RIGHT_SLEEVE', 'LEFT_SLEEVE', 'BANNER', 'OTHER');

-- CreateTable
CREATE TABLE "Sponsorship" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "valueCents" INTEGER NOT NULL DEFAULT 0,
    "paymentMethod" TEXT NOT NULL,
    "logoPlacement" "LogoPlacement" NOT NULL,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Sponsorship_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Sponsorship_createdAt_idx" ON "Sponsorship"("createdAt");
