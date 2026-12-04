"use client";

import { useActionState } from "react";
import { updateOrderAction } from "@/app/actions/admin-orders";
import { FormMessage, SubmitButton } from "./client";

export type EditItem = {
  id: string;
  productName: string;
  sizes: string[];
  allowBabyLook: boolean;
  ownerName: string;
  cpfMasked: string;
  birth: string; // yyyy-mm-dd ou ""
  size: string;
  babyLook: boolean;
  guardianName: string;
  price: string; // "120,00"
  allowDup: boolean;
  delivered: boolean;
  hasCpf: boolean;
  courtesy: boolean;
  sponsorName: string;
};

type Initial = { orderId: string; manual: boolean; organizer: boolean; paid: boolean; buyerName: string; buyerPhone: string; buyerEmail: string; items: EditItem[] };

function F({ label, id, error, hint, children }: { label: string; id: string; error?: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children}
      {hint && !error && <p className="hint">{hint}</p>}
      {error && <p className="error-text" role="alert">{error}</p>}
    </div>
  );
}

export function OrderEditForm({ init }: { init: Initial }) {
  const [state, action] = useActionState(updateOrderAction, null);
  const e = state?.fieldErrors ?? {};
  const v = state?.values;
  const val = (k: string, fallback: string) => v?.[k] ?? fallback;
  const chk = (k: string, fallback: boolean) => (v ? v[k] === "on" : fallback);

  return (
    <form action={action} className="space-y-6">
      <input type="hidden" name="id" value={init.orderId} />
      <input type="hidden" name="count" value={init.items.length} />
      <FormMessage state={state} />

      <section className="card-flat space-y-4 p-5">
        <h2 className="h-display text-2xl text-navy">{init.manual ? "Referência do pedido" : "Comprador"}</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <F label={init.manual ? "Referência (nome de identificação)" : "Nome do comprador"} id="buyerName">
            <input id="buyerName" name="buyerName" required maxLength={120} className="input" defaultValue={val("buyerName", init.buyerName)} />
          </F>
          <F label="WhatsApp (opcional)" id="buyerPhone">
            <input id="buyerPhone" name="buyerPhone" inputMode="tel" className="input" placeholder="(49) 99999-9999" defaultValue={val("buyerPhone", init.buyerPhone)} />
          </F>
          <F label="E-mail (opcional)" id="buyerEmail">
            <input id="buyerEmail" name="buyerEmail" type="email" className="input" defaultValue={val("buyerEmail", init.buyerEmail)} />
          </F>
        </div>
      </section>

      {init.items.map((it, i) => {
        const k = (f: string) => `i${i}_${f}`;
        return (
          <section key={it.id} className={`card-flat space-y-4 p-5 ${Object.keys(e).some((x) => x.startsWith(`i${i}_`)) ? "!border-2 !border-red" : ""}`}>
            <input type="hidden" name={k("id")} value={it.id} />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="h-display text-2xl text-navy">Abadá {i + 1} <span className="text-base text-muted">· {it.productName}</span></h3>
              {it.delivered && <span className="badge badge-green">Já entregue</span>}
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <F label="Nome completo do dono" id={k("ownerName")} error={e[k("ownerName")]}>
                <input id={k("ownerName")} name={k("ownerName")} required className="input" autoComplete="off" defaultValue={val(k("ownerName"), it.ownerName)} aria-invalid={!!e[k("ownerName")] || undefined} />
              </F>
              {(!init.manual || it.hasCpf) && (
                <F label="CPF do dono" id={k("ownerCpf")} error={e[k("ownerCpf")]} hint={it.hasCpf ? `Atual: ${it.cpfMasked}. Deixe em branco para manter.` : undefined}>
                  <input id={k("ownerCpf")} name={k("ownerCpf")} className="input" inputMode="numeric" placeholder="000.000.000-00" autoComplete="off" defaultValue={val(k("ownerCpf"), "")} aria-invalid={!!e[k("ownerCpf")] || undefined} />
                </F>
              )}
              <F label={init.manual ? "Data de nascimento (opcional)" : "Data de nascimento"} id={k("ownerBirthDate")} error={e[k("ownerBirthDate")]}>
                <input id={k("ownerBirthDate")} name={k("ownerBirthDate")} type="date" className="input" required={!init.manual} defaultValue={val(k("ownerBirthDate"), it.birth)} aria-invalid={!!e[k("ownerBirthDate")] || undefined} />
              </F>
              <F label="Tamanho" id={k("size")} error={e[k("size")]}>
                <select key={val(k("size"), it.size)} id={k("size")} name={k("size")} className="input" defaultValue={val(k("size"), it.size)}>
                  {it.sizes.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </F>
              <F label="Responsável legal (obrigatório para menores de 18)" id={k("guardianName")} error={e[k("guardianName")]}>
                <input id={k("guardianName")} name={k("guardianName")} className="input" autoComplete="off" defaultValue={val(k("guardianName"), it.guardianName)} />
              </F>
              {init.manual && it.courtesy && (
                <div className="field"><p className="label">Cortesia</p><p className="rounded-lg bg-[#e7f6ea] p-2 text-sm font-bold text-[#0f5a25]">Patrocinador: {it.sponsorName || "—"} · sem cobrança</p></div>
              )}
              {init.manual && !it.courtesy && (
                <F label="Preço (R$)" id={k("price")} error={e[k("price")]} hint="Alterar o preço muda o total do pedido.">
                  <input id={k("price")} name={k("price")} inputMode="decimal" className="input" defaultValue={val(k("price"), it.price)} aria-invalid={!!e[k("price")] || undefined} />
                </F>
              )}
            </div>
            <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm font-bold">
              {it.allowBabyLook && (
                <label className="flex items-center gap-2"><input key={String(chk(k("babyLook"), it.babyLook))} type="checkbox" name={k("babyLook")} className="h-5 w-5" defaultChecked={chk(k("babyLook"), it.babyLook)} /> Baby Look</label>
              )}
              {init.organizer && (
                <label className="flex items-center gap-2"><input key={String(chk(k("allowDup"), it.allowDup))} type="checkbox" name={k("allowDup")} className="h-5 w-5" defaultChecked={chk(k("allowDup"), it.allowDup)} /> Liberar homônimo (outro abadá com o mesmo nome)</label>
              )}
            </div>
            {e[k("babyLook")] && <p className="error-text">{e[k("babyLook")]}</p>}
          </section>
        );
      })}

      <section className="card-flat space-y-3 p-5">
        <F label="Motivo da correção (fica registrado no pedido)" id="reason" hint="Ex.: CPF digitado errado, trocou o tamanho a pedido do cliente.">
          <input id="reason" name="reason" required minLength={3} maxLength={200} className="input" defaultValue={val("reason", "")} />
        </F>
        {init.paid && <p className="alert alert-info text-sm">Este pedido já está <strong>pago</strong>. A correção não mexe no pagamento; se o total mudar, confira o valor recebido.</p>}
        <div className="flex flex-wrap gap-2">
          <SubmitButton className="btn btn-red" pending="Salvando…">Salvar alterações</SubmitButton>
          <a href={`/admin/pedidos/${init.orderId}`} className="btn btn-white">Cancelar</a>
        </div>
      </section>
    </form>
  );
}
