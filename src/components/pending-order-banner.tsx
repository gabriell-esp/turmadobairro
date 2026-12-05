import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { brl, fmtDateTime, orderCode } from "@/lib/format";

/**
 * Aviso no topo do site para quem tem um pedido sem pagar (ou com a reserva vencida há menos de um dia):
 * quem sai do app de pagamento e volta ao site encontra aqui o caminho para continuar, sem refazer a compra.
 */
export async function PendingOrderBanner() {
  const user = await getCurrentUser();
  if (!user) return null;
  const now = new Date();
  const order = await db.order.findFirst({
    where: {
      userId: user.id,
      OR: [{ status: "PENDING" }, { status: "EXPIRED", expiresAt: { gt: new Date(now.getTime() - 24 * 3600_000) } }],
    },
    orderBy: { createdAt: "desc" },
    select: { id: true, number: true, status: true, expiresAt: true, totalCents: true },
  });
  if (!order) return null;
  const live = order.status === "PENDING" && order.expiresAt > now;
  return (
    <div className="border-b-2 border-ink bg-gold-light">
      <div className="container-page flex flex-wrap items-center justify-between gap-3 py-3 text-sm font-bold text-ink">
        <p>
          {live
            ? `Você tem um pedido aguardando pagamento: ${orderCode(order.number)} · ${brl(order.totalCents)} · reservado até ${fmtDateTime(order.expiresAt)}.`
            : `A reserva do pedido ${orderCode(order.number)} (${brl(order.totalCents)}) venceu. Reative sem preencher tudo de novo.`}
        </p>
        <a href={`/pagar/${order.id}`} className="btn btn-sm btn-red">{live ? "Continuar pagamento" : "Reativar pedido"}</a>
      </div>
    </div>
  );
}
