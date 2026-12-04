import { Prisma } from "@prisma/client";
import { db } from "./db";
import { blindIndex, decryptCpf, encrypt } from "./crypto";
import {
  CONFLICT_MESSAGES, MAX_PRICE_CENTS, MIN_PRICE_CENTS, OrderError, appendNote, findConflicts, findInternalDuplicates,
  type ItemError,
} from "./orders";
import { feeForSubtotal } from "./fees";
import { BABY_LOOK_SIZES, ageOn, cleanName, isFullName, isValidCpf, nameKey, normalizePhone, onlyDigits } from "./validators";

export type OrderEditItem = {
  id: string;
  ownerName: string;
  /** Vazio/ausente = manter o CPF atual. */
  ownerCpf?: string | null;
  ownerBirthDate: Date | null;
  size: string;
  babyLook: boolean;
  guardianName?: string | null;
  /** Só vale em venda manual (source SELLER); ignorado/recusado na compra pelo site. */
  priceCents?: number | null;
  /** Somente organizador envia true/false; `undefined` = não mexer na liberação de homônimo. */
  allowDuplicateName?: boolean;
};

export type OrderEditInput = {
  buyerName: string;
  buyerPhone: string | null; // texto digitado; vazio = sem telefone
  buyerEmail: string | null;
  /** Por que está corrigindo (vai para as observações do pedido). */
  reason: string;
  items: OrderEditItem[];
};

const fmtBR = (d: Date) => d.toISOString().slice(0, 10).split("-").reverse().join("/");
const money = (c: number) => (c / 100).toFixed(2).replace(".", ",");

/**
 * Corrige os dados de um pedido (pendente ou pago). Mantém todas as regras: nome completo, CPF válido,
 * CPF/nome únicos no Kerb, tamanho do modelo, Baby Look, responsável de menor e preço.
 * Devolve a lista do que mudou (vazia = nada a salvar). Nunca coloca CPF em texto nas anotações.
 */
export async function updateOrder(
  orderId: string,
  input: OrderEditInput,
  opts: { actorName: string },
): Promise<{ changes: string[]; linkReset: boolean }> {
  const order = await db.order.findUnique({ where: { id: orderId }, include: { items: { include: { product: true }, orderBy: { createdAt: "asc" } } } });
  if (!order) throw new OrderError("Pedido não encontrado.");
  if (order.status !== "PENDING" && order.status !== "PAID") throw new OrderError("Só é possível editar pedidos pendentes ou pagos.");

  const manual = order.source === "SELLER";
  const byId = new Map(order.items.map((i) => [i.id, i]));
  if (input.items.length !== order.items.length || input.items.some((i) => !byId.has(i.id)))
    throw new OrderError("Os abadás do pedido mudaram. Recarregue a página e tente de novo.");

  const errors: ItemError[] = [];
  const buyerName = cleanName(input.buyerName);
  if (buyerName.length < 2) throw new OrderError(manual ? "Informe a referência do pedido." : "Informe o nome do comprador.");
  const phoneRaw = (input.buyerPhone ?? "").trim();
  const buyerPhone = phoneRaw ? normalizePhone(phoneRaw) : null;
  if (phoneRaw && !buyerPhone) throw new OrderError("WhatsApp inválido. Use DDD + número, ex.: (49) 99999-9999.");
  const emailRaw = (input.buyerEmail ?? "").trim().toLowerCase();
  if (emailRaw && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailRaw)) throw new OrderError("E-mail inválido.");

  type Next = { cpfDigits: string; cpfChanged: boolean; nameKeyValue: string | null; priceCents: number };
  const next: Next[] = [];
  const changes: string[] = [];

  input.items.forEach((it, index) => {
    const cur = byId.get(it.id)!;
    const name = cleanName(it.ownerName);
    if (!isFullName(name)) errors.push({ index, field: "name", message: "Informe o nome completo." });

    const curCpf = onlyDigits(decryptCpf(cur.ownerCpfEnc));
    const typed = onlyDigits(it.ownerCpf ?? "");
    const cpfDigits = typed || curCpf;
    if (typed && !isValidCpf(typed)) errors.push({ index, field: "cpf", message: "CPF inválido." });

    if (!manual && !it.ownerBirthDate) errors.push({ index, field: "birth", message: "Informe a data de nascimento." });

    if (!cur.product.sizes.includes(it.size)) errors.push({ index, field: "size", message: "Tamanho indisponível neste modelo." });
    if (it.babyLook) {
      if (!cur.product.allowBabyLook) errors.push({ index, field: "babyLook", message: "Este modelo não tem Baby Look." });
      else if (!(BABY_LOOK_SIZES as readonly string[]).includes(it.size)) errors.push({ index, field: "size", message: "Baby Look não está disponível neste tamanho." });
    }
    const guardian = cleanName(it.guardianName ?? "");
    if (it.ownerBirthDate && ageOn(it.ownerBirthDate) < 18 && !guardian)
      errors.push({ index, field: "guardian", message: "Para menores de 18 anos, informe o responsável legal." });

    let priceCents = cur.priceCents;
    if (!cur.courtesy && it.priceCents != null && it.priceCents !== cur.priceCents) {
      if (!manual) errors.push({ index, field: "price", message: "O preço de uma compra pelo site não pode ser alterado." });
      else if (!Number.isInteger(it.priceCents) || it.priceCents < MIN_PRICE_CENTS || it.priceCents > MAX_PRICE_CENTS)
        errors.push({ index, field: "price", message: "Preço entre R$ 1,00 e R$ 100.000,00." });
      else priceCents = it.priceCents;
    }

    const sameName = nameKey(name) === nameKey(cur.ownerName);
    const keepNull = cur.ownerNameKey === null && sameName;
    const nameKeyValue = it.allowDuplicateName === true ? null : it.allowDuplicateName === false ? nameKey(name) : keepNull ? null : nameKey(name);
    next.push({ cpfDigits, cpfChanged: !!typed && typed !== curCpf, nameKeyValue, priceCents });

    // descrição das mudanças (sem CPF)
    const who = cur.ownerName;
    if (name !== cur.ownerName) changes.push(`nome "${cur.ownerName}" → "${name}"`);
    if (typed && typed !== curCpf) changes.push(`CPF de ${who} alterado`);
    const curBirth = cur.ownerBirthDate ? fmtBR(cur.ownerBirthDate) : "—";
    const newBirth = it.ownerBirthDate ? fmtBR(it.ownerBirthDate) : "—";
    if (curBirth !== newBirth) changes.push(`nascimento de ${who}: ${curBirth} → ${newBirth}`);
    if (it.size !== cur.size) changes.push(`tamanho de ${who}: ${cur.size} → ${it.size}`);
    if (it.babyLook !== cur.babyLook) changes.push(`Baby Look de ${who}: ${cur.babyLook ? "sim" : "não"} → ${it.babyLook ? "sim" : "não"}`);
    if ((guardian || null) !== (cur.guardianName ?? null)) changes.push(`responsável de ${who}: ${cur.guardianName ?? "—"} → ${guardian || "—"}`);
    if (priceCents !== cur.priceCents) changes.push(`preço de ${who}: R$ ${money(cur.priceCents)} → R$ ${money(priceCents)}`);
    if ((nameKeyValue === null) !== (cur.ownerNameKey === null)) changes.push(`homônimo de ${who}: ${nameKeyValue === null ? "liberado" : "não liberado"}`);
  });
  if (errors.length) throw new OrderError("Revise os campos destacados.", errors);

  if (buyerName !== order.buyerName) changes.push(`${manual ? "referência" : "comprador"}: "${order.buyerName}" → "${buyerName}"`);
  if ((buyerPhone ?? null) !== (order.buyerPhone ?? null)) changes.push("WhatsApp do pedido alterado");
  if ((emailRaw || null) !== (order.buyerEmail ?? null)) changes.push("e-mail do pedido alterado");

  if (!changes.length) return { changes: [], linkReset: false };
  const reason = input.reason.trim().replace(/\s+/g, " ").slice(0, 200);
  if (reason.length < 3) throw new OrderError("Explique o motivo da correção.");

  // CPF/nome repetidos: dentro do pedido e contra o resto do Kerb (ignorando este próprio pedido)
  const candidates = input.items.map((it, i) => ({ cpf: next[i].cpfDigits, name: it.ownerName, allowDuplicateName: next[i].nameKeyValue === null }));
  findInternalDuplicates(candidates).forEach((v, index) => {
    if (v.cpf) errors.push({ index, field: "cpf", message: CONFLICT_MESSAGES.cpfInternal });
    if (v.name) errors.push({ index, field: "name", message: CONFLICT_MESSAGES.nameInternal });
  });
  if (errors.length) throw new OrderError("Há dados repetidos no pedido.", errors);

  const subtotal = next.reduce((s, n) => s + n.priceCents, 0);
  // a taxa do Mercado Pago acompanha o novo subtotal (mesmo percentual do pedido original)
  const feeCents = feeForSubtotal(subtotal, order.feeBps);
  const total = subtotal + feeCents;
  const totalChanged = total !== order.totalCents;
  const linkReset = totalChanged && order.status === "PENDING";
  if (totalChanged) changes.push(`total do pedido: R$ ${money(order.totalCents)} → R$ ${money(total)}`);

  try {
    await db.$transaction(
      async (tx) => {
        const conflicts = await findConflicts(tx, order.eventId, candidates, order.id);
        conflicts.forEach((v, index) => {
          if (v.cpf) errors.push({ index, field: "cpf", message: CONFLICT_MESSAGES.cpf });
          if (v.name) errors.push({ index, field: "name", message: CONFLICT_MESSAGES.name });
        });
        if (errors.length) throw new OrderError("Alguns dados já possuem abadá neste Kerb.", errors);

        for (const [i, it] of input.items.entries()) {
          const n = next[i];
          await tx.orderItem.update({
            where: { id: it.id },
            data: {
              ownerName: cleanName(it.ownerName),
              ownerNameKey: n.nameKeyValue,
              ...(n.cpfChanged ? { ownerCpfEnc: encrypt(n.cpfDigits), ownerCpfHash: blindIndex(n.cpfDigits) } : {}),
              ownerBirthDate: it.ownerBirthDate,
              size: it.size,
              babyLook: it.babyLook,
              guardianName: cleanName(it.guardianName ?? "") || null,
              priceCents: n.priceCents,
            },
          });
        }
        await tx.order.update({
          where: { id: order.id },
          data: {
            buyerName,
            buyerPhone,
            buyerEmail: emailRaw || null,
            totalCents: total,
            feeCents,
            // total mudou num pedido pendente: o link antigo cobraria o valor errado → gera outro
            ...(linkReset ? { mpInitPoint: null, mpPreferenceId: null } : {}),
            notes: appendNote(
              order.notes,
              `Pedido editado por ${opts.actorName}: ${changes.join("; ")}. Motivo: ${reason}${linkReset ? ". Link de pagamento anterior descartado: gere um novo." : ""}`,
            ),
          },
        });
      },
      { timeout: 20_000, maxWait: 10_000 },
    );
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")
      throw new OrderError("Outro pedido acabou de registrar um desses dados (CPF ou nome). Revise e tente de novo.");
    throw e;
  }
  return { changes, linkReset };
}
