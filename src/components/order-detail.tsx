import Link from "next/link";
import { decryptCpf } from "@/lib/crypto";
import { brl, fmtBirth, fmtDateTime, orderCode } from "@/lib/format";
import { maskCpf, onlyDigits } from "@/lib/validators";
import type { Event, Order, OrderItem, Product, WhatsAppMessage } from "@prisma/client";
import { StatusBadge } from "./ui";

export type OrderFull = Order & { items: (OrderItem & { product: Product })[]; event: Event; messages: WhatsAppMessage[] };

export function OrderDetail({ order, showPay = true, showCpf = "masked" }: { order: OrderFull; showPay?: boolean; showCpf?: "masked" | "none" }) {
  const confirm = order.messages.filter((m) => m.kind === "ORDER_CONFIRMATION").sort((a, b) => +b.createdAt - +a.createdAt)[0];
  const expired = order.expiresAt < new Date();
  return (
    <div className="space-y-6">
      <div className="card flex flex-wrap items-center justify-between gap-4 p-6">
        <div>
          <p className="text-xs font-extrabold uppercase tracking-widest text-muted">Pedido</p>
          <p className="h-display text-4xl text-navy">{orderCode(order.number)}</p>
          <p className="text-sm text-muted">Feito em {fmtDateTime(order.createdAt)} · {order.event.name}</p>
        </div>
        <div className="text-right">
          <StatusBadge status={order.status} />
          <p className="h-display mt-1 text-4xl text-red">{brl(order.totalCents)}</p>
        </div>
      </div>

      {order.status === "PENDING" && !expired && showPay && (
        <div className="alert alert-info flex flex-wrap items-center justify-between gap-3">
          <span>Pedido reservado até <strong>{fmtDateTime(order.expiresAt)}</strong>. Conclua o pagamento para garantir seus abadás.</span>
          <a href={`/pagar/${order.id}`} className="btn btn-sm btn-red">Pagar agora</a>
        </div>
      )}
      {(order.status === "EXPIRED" || (order.status === "PENDING" && expired)) && (
        <div className="alert alert-error">
          <p>O prazo para pagamento terminou e a reserva venceu.</p>
          {showPay && (
            <p className="mt-2 flex flex-wrap items-center gap-3">
              <a href={`/pagar/${order.id}`} className="btn btn-sm btn-red">Reativar pedido e pagar</a>
              <span className="text-sm">Se os abadás ainda estiverem livres, você segue sem preencher tudo de novo. Ou <Link href="/loja" className="underline">faça uma nova compra</Link>.</span>
            </p>
          )}
        </div>
      )}
      {order.status === "PAID" && (
        <div className="alert alert-ok">
          Pagamento aprovado{order.paidAt ? ` em ${fmtDateTime(order.paidAt)}` : ""}.{" "}
          {confirm?.status === "SENT"
            ? "A confirmação foi enviada para o seu WhatsApp. ✅"
            : confirm?.status === "FAILED"
              ? "Não conseguimos enviar o WhatsApp, mas seu pedido está confirmado. Guarde este número."
              : "Estamos enviando a confirmação para o seu WhatsApp."}
        </div>
      )}
      {order.needsAttention && order.status === "PAID" && (
        <div className="alert alert-info">Seu pedido está em análise pela organização. Se precisar, fale com a gente informando o número do pedido.</div>
      )}

      <div className="card overflow-x-auto">
        <table className="table">
          <thead>
            <tr><th>Dono do abadá</th>{showCpf !== "none" && <th>CPF</th>}<th>Nasc.</th><th>Modelo</th><th>Tam.</th><th className="text-right">Valor</th></tr>
          </thead>
          <tbody>
            {order.items.map((i) => (
              <tr key={i.id}>
                <td className="font-bold">{i.ownerName}{i.deliveredAt && <span className="badge badge-green ml-2">Retirado</span>}</td>
                {showCpf !== "none" && <td className="whitespace-nowrap">{maskCpf(decryptCpf(i.ownerCpfEnc))}</td>}
                <td className="whitespace-nowrap">{fmtBirth(i.ownerBirthDate)}</td>
                <td>{i.product.name}</td>
                <td>{i.size}{i.babyLook ? " · Baby Look" : ""}</td>
                <td className="text-right font-bold">{i.courtesy ? "Cortesia" : brl(i.priceCents)}</td>
              </tr>
            ))}
            {order.feeCents > 0 && (
              <tr><td colSpan={showCpf !== "none" ? 5 : 4} className="text-right text-sm text-muted">Taxa de pagamento (Mercado Pago)</td><td className="text-right font-bold">{brl(order.feeCents)}</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
