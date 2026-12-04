"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { assertPermission } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { parsePriceCents, cleanName } from "@/lib/validators";
import { PLACEMENT_VALUES } from "@/lib/sponsors";

const P = "/admin/patrocinios";
/** Volta para a lista do ano em que o usuário estava (`ano`), com a mensagem. */
const go = (kind: "msg" | "err", text: string, ano?: number | string | null): never => {
  const q = new URLSearchParams();
  if (ano) q.set("ano", String(ano));
  q.set(kind, text);
  return redirect(`${P}?${q}`);
};
const yearOf = (formData: FormData) => {
  const y = Number(formData.get("ano") ?? formData.get("year"));
  return Number.isInteger(y) && y >= 2000 && y <= 2100 ? y : null;
};

const schema = z.object({
  name: z.string().transform(cleanName).refine((v) => v.length >= 2 && v.length <= 120, "Informe o nome do patrocinador (2 a 120 letras)."),
  paymentMethod: z.string().transform((v) => v.trim().replace(/\s+/g, " ")).refine((v) => v.length >= 2 && v.length <= 200, "Informe a forma de pagamento (ex.: Pix, ou o que foi dado em troca)."),
  logoPlacement: z.enum(PLACEMENT_VALUES, { message: "Escolha o local da logotipo." }),
  notes: z.string().transform((v) => v.trim()).refine((v) => v.length <= 300, "Observações: no máximo 300 caracteres."),
  year: z.coerce.number({ message: "Escolha o ano do patrocínio." }).int().min(2000, "Ano inválido.").max(2100, "Ano inválido."),
});

function parseForm(formData: FormData) {
  const parsed = schema.safeParse({
    name: String(formData.get("name") ?? ""),
    paymentMethod: String(formData.get("paymentMethod") ?? ""),
    logoPlacement: String(formData.get("logoPlacement") ?? ""),
    notes: String(formData.get("notes") ?? ""),
    year: String(formData.get("year") ?? ""),
  });
  if (!parsed.success) go("err", parsed.error.issues[0]?.message ?? "Dados inválidos.", yearOf(formData));
  const rawValue = String(formData.get("value") ?? "").trim();
  // Valor vazio = R$ 0,00 (patrocínio pago só em troca de algo)
  const valueCents = rawValue === "" ? 0 : parsePriceCents(rawValue);
  if (valueCents === null || valueCents > 100_000_000) go("err", "Valor inválido. Use números, ex.: 1500 ou 1.500,00 (deixe em branco se foi só em troca).", yearOf(formData));
  const d = parsed.data!;
  return { name: d.name, paymentMethod: d.paymentMethod, logoPlacement: d.logoPlacement, notes: d.notes || null, valueCents: valueCents!, year: d.year };
}

export async function createSponsorshipAction(formData: FormData) {
  const user = await assertPermission("sponsors.manage");
  const data = parseForm(formData);
  // "Já foi pago" marcado no lançamento (ex.: patrocínios de anos anteriores): entra como pago, sem data.
  const paid = formData.get("paid") === "on";
  const s = await db.sponsorship.create({ data: { ...data, paid } });
  await audit({ id: user.id, name: user.name }, "sponsor.create", "Sponsorship", s.id, { name: data.name, year: data.year, valueCents: data.valueCents, paid });
  go("msg", `Patrocínio de ${data.name} (${data.year}) lançado.`, data.year);
}

export async function updateSponsorshipAction(formData: FormData) {
  const user = await assertPermission("sponsors.manage");
  const id = String(formData.get("id") ?? "");
  const data = parseForm(formData);
  const found = await db.sponsorship.findUnique({ where: { id }, select: { id: true } });
  if (!found) go("err", "Patrocínio não encontrado.", yearOf(formData));
  await db.sponsorship.update({ where: { id }, data });
  await audit({ id: user.id, name: user.name }, "sponsor.update", "Sponsorship", id, { name: data.name, year: data.year, valueCents: data.valueCents });
  go("msg", `Patrocínio de ${data.name} atualizado.`, data.year);
}

/** Marca como pago (ou desfaz, com `paid=0`). */
export async function setSponsorshipPaidAction(formData: FormData) {
  const user = await assertPermission("sponsors.manage");
  const id = String(formData.get("id") ?? "");
  const paid = String(formData.get("paid") ?? "") === "1";
  const s = await db.sponsorship.findUnique({ where: { id } });
  if (!s) go("err", "Patrocínio não encontrado.", yearOf(formData));
  await db.sponsorship.update({ where: { id }, data: { paid, paidAt: paid ? new Date() : null } });
  await audit({ id: user.id, name: user.name }, paid ? "sponsor.paid" : "sponsor.unpaid", "Sponsorship", id, { name: s!.name, year: s!.year, valueCents: s!.valueCents });
  go("msg", paid ? `Patrocínio de ${s!.name} marcado como PAGO.` : `Pagamento de ${s!.name} desfeito (voltou para "a receber").`, s!.year);
}

export async function deleteSponsorshipAction(formData: FormData) {
  const user = await assertPermission("sponsors.manage");
  const id = String(formData.get("id") ?? "");
  const s = await db.sponsorship.findUnique({ where: { id } });
  if (!s) go("err", "Patrocínio não encontrado.", yearOf(formData));
  await db.sponsorship.delete({ where: { id } });
  await audit({ id: user.id, name: user.name }, "sponsor.delete", "Sponsorship", id, { name: s!.name, year: s!.year, valueCents: s!.valueCents });
  go("msg", `Patrocínio de ${s!.name} excluído.`, s!.year);
}
