"use server";

import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { HOLD_MINUTES, OrderError, reviveOrder } from "@/lib/orders";
import { ensureCheckoutUrl } from "@/lib/payments";
import { rateLimit } from "@/lib/rate-limit";
import type { FormState } from "./types";

/** Tempo extra dado a quem reativa o pedido para pagar (mais folga que a reserva normal). */
const REVIVE_HOLD_MINUTES = Math.max(HOLD_MINUTES, 60);

/**
 * Quem saiu do pagamento e voltou depois do prazo reativa o pedido sem preencher tudo de novo.
 * O endereço do pedido (id aleatório) funciona como chave de acesso, como já ocorre nas vendas de vendedor.
 */
export async function reviveAndPayAction(_: FormState, formData: FormData): Promise<FormState> {
  const id = String(formData.get("id") ?? "");
  if (!id) return { error: "Pedido inválido." };
  const rl = await rateLimit(`revive:${id}`, 8, 900);
  if (!rl.ok) return { error: "Muitas tentativas. Aguarde alguns minutos e tente de novo." };

  const order = await db.order.findUnique({ where: { id }, select: { id: true, status: true } });
  if (!order) return { error: "Não encontramos este pedido." };
  if (order.status === "PAID") redirect(`/pedido/${id}/obrigado`);

  let url: string;
  try {
    await reviveOrder(id, { holdMinutes: REVIVE_HOLD_MINUTES });
    url = await ensureCheckoutUrl(id);
  } catch (e) {
    if (e instanceof OrderError) return { error: e.message };
    console.error("[pagar] falha ao reativar", e);
    return { error: "Não foi possível reativar o pedido agora. Tente de novo em instantes." };
  }
  redirect(url);
}
