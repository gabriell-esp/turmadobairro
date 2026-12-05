import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { resolvePayment } from "@/lib/payments";
import { brl, fmtDateTime, orderCode } from "@/lib/format";
import { PageHero } from "@/components/page-shell";
import { ReviveOrderForm } from "@/components/revive-order-form";

export const metadata: Metadata = { title: "Pagamento do pedido", robots: { index: false } };
export const dynamic = "force-dynamic";

/**
 * Endereço fixo de pagamento de um pedido. Abre o Mercado Pago (gerando o link de novo se preciso); se a reserva
 * venceu, oferece reativar o pedido. Mostra só dados sem informação pessoal (quantidade, tamanhos e total).
 */
export default async function PagarPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const res = await resolvePayment(id);
  if (res.kind === "redirect") redirect(res.url);
  if (res.kind === "paid") redirect(`/pedido/${id}/obrigado`);

  const order = res.kind === "expired" ? await db.order.findUnique({ where: { id }, include: { items: true, event: true } }) : null;

  return (
    <>
      <PageHero title="Pagamento do pedido" />
      <section className="container-page max-w-2xl py-12">
        {res.kind === "expired" && order ? (
          <div className="card space-y-4 p-6">
            <p className="h-display text-3xl text-navy">Pedido {orderCode(order.number)}</p>
            <p className="alert alert-info">
              A reserva deste pedido venceu em {fmtDateTime(order.expiresAt)} e o link de pagamento deixou de valer.
              Você não precisa preencher tudo de novo: reative o pedido e siga para o pagamento.
            </p>
            <p>{order.items.length} {order.items.length === 1 ? "abadá" : "abadás"} · {order.event.name}</p>
            <p className="text-sm text-muted">Tamanhos: {order.items.map((i) => `${i.size}${i.babyLook ? " (Baby Look)" : ""}`).join(", ")}</p>
            <p className="text-lg">Total: <strong>{brl(order.totalCents)}</strong></p>
            <ReviveOrderForm orderId={order.id} />
            <p className="text-xs text-muted">Se os abadás ou os dados dos donos já tiverem sido usados em outra compra nesse meio-tempo, avisaremos aqui.</p>
          </div>
        ) : (
          <div className="card space-y-4 p-6 text-center">
            <p className="alert alert-error">{res.kind === "closed" || res.kind === "error" ? res.message : "Não foi possível abrir o pagamento."}</p>
            <div className="flex flex-wrap justify-center gap-3">
              <Link href="/loja" className="btn btn-red">Ver abadás</Link>
              <Link href="/minha-conta/pedidos" className="btn btn-white">Meus pedidos</Link>
            </div>
          </div>
        )}
      </section>
    </>
  );
}
