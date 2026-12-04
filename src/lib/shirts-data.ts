import type { PrismaClient } from "@prisma/client";
import type { ShirtItem } from "./shirts";

/** Abadás ativos do evento em pedidos pagos ou aguardando pagamento. */
export async function loadShirtItems(db: PrismaClient, eventId: string): Promise<ShirtItem[]> {
  const rows = await db.orderItem.findMany({
    where: { eventId, active: true, order: { status: { in: ["PAID", "PENDING"] } } },
    select: { productId: true, size: true, babyLook: true, courtesy: true, product: { select: { name: true } }, order: { select: { status: true } } },
  });
  return rows.map((r) => ({
    productId: r.productId,
    productName: r.product.name,
    size: r.size,
    babyLook: r.babyLook,
    courtesy: r.courtesy,
    orderStatus: r.order.status === "PAID" ? "PAID" : "PENDING",
  }));
}
