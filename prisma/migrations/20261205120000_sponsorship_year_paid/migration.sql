-- AlterTable: ano da edição (linhas antigas assumem o ano em que foram lançadas), pago e data do pagamento
ALTER TABLE "Sponsorship" ADD COLUMN "year" INTEGER;
UPDATE "Sponsorship" SET "year" = EXTRACT(YEAR FROM "createdAt")::INTEGER;
ALTER TABLE "Sponsorship" ALTER COLUMN "year" SET NOT NULL;
ALTER TABLE "Sponsorship" ADD COLUMN "paid" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Sponsorship" ADD COLUMN "paidAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "Sponsorship_year_idx" ON "Sponsorship"("year");
