-- Order: taxa do Mercado Pago repassada ao comprador
ALTER TABLE "Order" ADD COLUMN "feeCents" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Order" ADD COLUMN "feeBps" INTEGER NOT NULL DEFAULT 0;

-- OrderItem: cortesia de patrocinador e CPF opcional (vendas manuais sem CPF).
-- Os índices únicos parciais por CPF continuam valendo: valores nulos não colidem.
ALTER TABLE "OrderItem" ADD COLUMN "courtesy" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "OrderItem" ADD COLUMN "sponsorName" TEXT;
ALTER TABLE "OrderItem" ALTER COLUMN "ownerCpfEnc" DROP NOT NULL;
ALTER TABLE "OrderItem" ALTER COLUMN "ownerCpfHash" DROP NOT NULL;
