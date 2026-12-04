import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { getCurrentEvent } from "@/lib/event";
import { brl, fmtDate } from "@/lib/format";
import { LOGO_PLACEMENTS, centsToInput, deltaPct, placementLabel, summarize } from "@/lib/sponsors";
import { createSponsorshipAction, deleteSponsorshipAction, setSponsorshipPaidAction, updateSponsorshipAction } from "@/app/actions/admin-sponsors";
import { ConfirmSubmit } from "@/components/client";
import { AdminTitle, Empty, Kpi, Panel } from "@/components/admin-ui";

export const metadata: Metadata = { title: "Patrocínios" };
export const dynamic = "force-dynamic";

type Initial = { id: string; name: string; valueCents: number; paymentMethod: string; logoPlacement: string; notes: string | null; year: number };

/** Campos do formulário (usado para lançar e para editar). `idp` evita ids repetidos na página. */
function Fields({ idp, years, year, initial }: { idp: string; years: number[]; year: number; initial?: Initial }) {
  return (
    <>
      {initial && <input type="hidden" name="id" value={initial.id} />}
      <div className="field sm:col-span-2">
        <label htmlFor={`${idp}-name`}>Nome do patrocinador</label>
        <input id={`${idp}-name`} name="name" required minLength={2} maxLength={120} defaultValue={initial?.name} placeholder="Ex.: Mercado Central" className="input" />
      </div>
      <div className="field">
        <label htmlFor={`${idp}-year`}>Ano (edição do Kerb)</label>
        <select id={`${idp}-year`} name="year" required defaultValue={String(initial?.year ?? year)} className="input">
          {years.map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
        <p className="hint">Use o ano anterior para lançar a relação do ano passado.</p>
      </div>
      <div className="field">
        <label htmlFor={`${idp}-value`}>Valor (R$)</label>
        <input id={`${idp}-value`} name="value" inputMode="decimal" defaultValue={initial ? centsToInput(initial.valueCents) : ""} placeholder="1.500,00" className="input" />
        <p className="hint">Deixe em branco (ou 0) se foi só em troca de algo.</p>
      </div>
      <div className="field">
        <label htmlFor={`${idp}-place`}>Local da logotipo</label>
        <select id={`${idp}-place`} name="logoPlacement" required defaultValue={initial?.logoPlacement ?? ""} className="input">
          <option value="" disabled>Selecione…</option>
          {LOGO_PLACEMENTS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
        </select>
      </div>
      <div className="field">
        <label htmlFor={`${idp}-pay`}>Forma de pagamento</label>
        <input id={`${idp}-pay`} name="paymentMethod" required minLength={2} maxLength={200} defaultValue={initial?.paymentMethod} placeholder="Ex.: Pix, ou 30 chopes em troca" className="input" />
        <p className="hint">Texto livre: o meio de pagamento ou o que foi dado em troca.</p>
      </div>
      <div className="field sm:col-span-2">
        <label htmlFor={`${idp}-notes`}>Observações (opcional)</label>
        <input id={`${idp}-notes`} name="notes" maxLength={300} defaultValue={initial?.notes ?? ""} placeholder="Se for “Outro”, diga onde a logo vai" className="input" />
      </div>
      {!initial && (
        <label className="flex items-center gap-2 text-sm font-bold sm:col-span-2">
          <input type="checkbox" name="paid" className="h-5 w-5" /> Já foi pago (marque ao lançar patrocínios antigos)
        </label>
      )}
    </>
  );
}

const pctText = (d: number | null) => (d === null ? "—" : `${d > 0 ? "+" : ""}${d}%`);
const pctTone = (d: number | null) => (d === null || d === 0 ? "text-muted" : d > 0 ? "text-[#0f6a2c]" : "text-red");

function CompareRow({ label, prev, cur, money, noDelta }: { label: string; prev: number; cur: number; money?: boolean; noDelta?: boolean }) {
  const d = deltaPct(cur, prev);
  const fmt = (n: number) => (money ? brl(n) : String(n));
  return (
    <tr className="border-t border-ink/10">
      <th scope="row" className="py-2 pr-3 text-left font-bold">{label}</th>
      <td className="py-2 pr-3 text-right tabular-nums">{fmt(prev)}</td>
      <td className="py-2 pr-3 text-right font-extrabold tabular-nums">{fmt(cur)}</td>
      <td className={`py-2 text-right font-extrabold tabular-nums ${noDelta ? "text-muted" : pctTone(d)}`}>{noDelta ? "" : pctText(d)}</td>
    </tr>
  );
}

export default async function PatrociniosAdmin({ searchParams }: { searchParams: Promise<{ msg?: string; err?: string; ano?: string }> }) {
  await requirePermission("sponsors.manage");
  const sp = await searchParams;
  const event = await getCurrentEvent();
  const editionYear = event?.year ?? new Date().getFullYear() + 1;

  const all = await db.sponsorship.findMany({ orderBy: [{ paid: "asc" }, { createdAt: "desc" }] });
  const dbYears = [...new Set(all.map((s) => s.year))];
  // anos mostrados nas abas: o da edição atual, o anterior e qualquer outro que já tenha lançamentos
  const years = [...new Set([editionYear, editionYear - 1, ...dbYears])].sort((a, b) => b - a);
  const asked = Number(sp.ano);
  const year = years.includes(asked) ? asked : editionYear;
  // opções do formulário: do ano seguinte à edição até 5 anos antes (mais os já usados)
  const formYears = [...new Set([editionYear + 1, ...Array.from({ length: 6 }, (_, i) => editionYear - i), ...dbYears])].sort((a, b) => b - a);

  const items = all.filter((s) => s.year === year);
  const prevItems = all.filter((s) => s.year === year - 1);
  const cur = summarize(items);
  const prev = summarize(prevItems);
  const paidPct = cur.totalCents > 0 ? Math.round((cur.paidCents / cur.totalCents) * 100) : 0;
  const maxCents = Math.max(cur.totalCents, prev.totalCents, 1);

  return (
    <>
      <AdminTitle title="Patrocínios">Lance os patrocínios do Kerb: quem é, quanto, como foi pago, onde a logo vai aparecer — e marque quando o dinheiro entrar. Com os dois anos lançados, você compara a evolução.</AdminTitle>
      {sp.msg && <div role="status" className="alert alert-ok mb-4">{sp.msg}</div>}
      {sp.err && <div role="alert" className="alert alert-error mb-4">{sp.err}</div>}

      <nav aria-label="Ano" className="mb-5 flex flex-wrap gap-2">
        {years.map((y) => (
          <Link key={y} href={`/admin/patrocinios?ano=${y}`} aria-current={y === year ? "page" : undefined}
            className={`btn btn-sm ${y === year ? "btn-blue" : "btn-white"}`}>
            {y}{y === editionYear ? " (atual)" : ""}
          </Link>
        ))}
      </nav>

      <div className="mb-4 grid gap-4 sm:grid-cols-2 min-[1400px]:grid-cols-4">
        <Kpi label={`Patrocinadores ${year}`} value={String(cur.count)} sub={cur.inKind ? `${cur.inKind} só em troca (sem valor)` : undefined} />
        <Kpi label="Total em valores" value={brl(cur.totalCents)} tone="navy" />
        <Kpi label="Já recebido" value={brl(cur.paidCents)} tone="green" sub={`${cur.paidCount} de ${cur.count} marcados como pagos`} />
        <Kpi label="A receber" value={brl(cur.pendingCents)} tone={cur.pendingCents > 0 ? "red" : "green"} />
      </div>
      {cur.totalCents > 0 && (
        <div className="mb-6" aria-label={`${paidPct}% do valor já recebido`}>
          <div className="h-3 overflow-hidden rounded-full border-2 border-ink bg-white"><div className="h-full bg-[#1a9a43]" style={{ width: `${paidPct}%` }} /></div>
          <p className="mt-1 text-xs font-bold text-muted">{paidPct}% do valor de {year} já foi recebido</p>
        </div>
      )}

      <Panel title={`Comparativo ${year - 1} × ${year}`} className="mb-6">
        {prev.count === 0 ? (
          <p className="text-sm text-muted">Ainda não há patrocínios lançados em {year - 1}. Lance a relação do ano passado no formulário abaixo (escolha o ano {year - 1}) para ver o comparativo.</p>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[22rem] text-sm">
                <thead>
                  <tr className="text-xs uppercase tracking-wider text-muted">
                    <th className="pb-2 text-left">Indicador</th>
                    <th className="pb-2 text-right">{year - 1}</th>
                    <th className="pb-2 text-right">{year}</th>
                    <th className="pb-2 text-right">Variação</th>
                  </tr>
                </thead>
                <tbody>
                  <CompareRow label="Patrocinadores" prev={prev.count} cur={cur.count} />
                  <CompareRow label="Total em valores" prev={prev.totalCents} cur={cur.totalCents} money />
                  <CompareRow label="Já recebido" prev={prev.paidCents} cur={cur.paidCents} money />
                  <CompareRow label="A receber" prev={prev.pendingCents} cur={cur.pendingCents} money noDelta />
                  <CompareRow label="Só em troca" prev={prev.inKind} cur={cur.inKind} noDelta />
                </tbody>
              </table>
            </div>

            <div className="mt-5 space-y-2" aria-hidden="true">
              {([[year - 1, prev.totalCents, "bg-ink/40"], [year, cur.totalCents, "bg-blue"]] as const).map(([y, cents, color]) => (
                <div key={y} className="flex items-center gap-3 text-xs font-bold">
                  <span className="w-10 shrink-0">{y}</span>
                  <div className="h-5 flex-1 overflow-hidden rounded bg-ink/5"><div className={`h-full ${color}`} style={{ width: `${Math.round((cents / maxCents) * 100)}%` }} /></div>
                  <span className="w-28 shrink-0 text-right tabular-nums">{brl(cents)}</span>
                </div>
              ))}
            </div>

            <h3 className="h-display mt-6 text-xl text-navy">Por local da logotipo</h3>
            <div className="overflow-x-auto">
              <table className="mt-2 w-full min-w-[26rem] text-sm">
                <thead>
                  <tr className="text-xs uppercase tracking-wider text-muted">
                    <th className="pb-2 text-left">Local</th>
                    <th className="pb-2 text-right">{year - 1}</th>
                    <th className="pb-2 text-right">{year}</th>
                    <th className="pb-2 text-right">Valor {year - 1}</th>
                    <th className="pb-2 text-right">Valor {year}</th>
                  </tr>
                </thead>
                <tbody>
                  {LOGO_PLACEMENTS.map((p) => (
                    <tr key={p.value} className="border-t border-ink/10">
                      <th scope="row" className="py-2 pr-3 text-left font-bold">{p.label}</th>
                      <td className="py-2 pr-3 text-right tabular-nums">{prev.byPlacement[p.value].count}</td>
                      <td className="py-2 pr-3 text-right font-extrabold tabular-nums">{cur.byPlacement[p.value].count}</td>
                      <td className="py-2 pr-3 text-right tabular-nums">{brl(prev.byPlacement[p.value].cents)}</td>
                      <td className="py-2 text-right font-extrabold tabular-nums">{brl(cur.byPlacement[p.value].cents)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Panel>

      <Panel title="Lançar patrocínio" className="mb-6">
        <form action={createSponsorshipAction} className="grid gap-4 sm:grid-cols-2">
          <Fields idp="new" years={formYears} year={year} />
          <div className="sm:col-span-2"><button className="btn btn-red w-full sm:w-auto">Lançar patrocínio</button></div>
        </form>
      </Panel>

      <h2 className="h-display mb-1 text-2xl text-navy">Patrocínios de {year}</h2>
      <p className="mb-3 text-xs text-muted">Toque em uma linha para ver os detalhes, editar ou excluir.</p>
      {items.length === 0 ? <Empty>Nenhum patrocínio lançado em {year}.</Empty> : (
        <ul className="space-y-1.5">
          {items.map((s) => (
            <li key={s.id} className={`card-flat grid grid-cols-[1fr_auto] items-center gap-x-2 px-3 py-2 ${s.paid ? "" : "border-l-8 !border-l-[#e0a100]"}`}>
              {/* Linha resumida; clique para ver detalhes, editar ou excluir */}
              <details className="group min-w-0">
                <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-2 gap-y-0.5 [&::-webkit-details-marker]:hidden">
                  <span aria-hidden="true" className="text-xs text-muted transition-transform group-open:rotate-90">▶</span>
                  <span className="min-w-0 flex-1 basis-40 truncate font-extrabold text-navy">{s.name}</span>
                  <span className="badge badge-blue">{placementLabel(s.logoPlacement)}</span>
                  {s.paid && <span className="badge badge-green">✓ Pago</span>}
                  <span className="hidden min-w-0 truncate text-xs text-muted sm:block sm:max-w-[16rem]">{s.paymentMethod}</span>
                  <span className={`ml-auto font-extrabold tabular-nums ${s.valueCents > 0 ? "text-[#0f6a2c]" : "text-[#8a5a00]"}`}>{s.valueCents > 0 ? brl(s.valueCents) : "Troca"}</span>
                </summary>
                <div className="mt-2 space-y-3 border-t border-ink/10 pt-3">
                  <p className="text-sm"><span className="font-extrabold">Pagamento:</span> {s.paymentMethod}</p>
                  {s.notes && <p className="text-sm text-muted">{s.notes}</p>}
                  {s.paid && s.paidAt && <p className="text-sm text-muted">Pago em {fmtDate(s.paidAt)}</p>}
                  <div className="flex flex-wrap items-center gap-2">
                    {s.paid && (
                      <form action={setSponsorshipPaidAction}>
                        <input type="hidden" name="id" value={s.id} />
                        <input type="hidden" name="paid" value="0" />
                        <ConfirmSubmit message={`Desfazer o pagamento de ${s.name}? Ele volta para "a receber".`} className="btn btn-sm btn-white">Desfazer pagamento</ConfirmSubmit>
                      </form>
                    )}
                    <form action={deleteSponsorshipAction}>
                      <input type="hidden" name="id" value={s.id} />
                      <ConfirmSubmit message={`Excluir o patrocínio de ${s.name}? Isso não pode ser desfeito.`} className="btn btn-sm btn-ghost !text-red-dark">Excluir</ConfirmSubmit>
                    </form>
                  </div>
                  <form action={updateSponsorshipAction} className="grid gap-4 rounded-xl border-2 border-ink/10 p-4 sm:grid-cols-2">
                    <Fields idp={s.id} years={formYears} year={year} initial={s} />
                    <div className="flex flex-wrap gap-2 sm:col-span-2"><button className="btn btn-sm btn-blue">Salvar alterações</button></div>
                  </form>
                </div>
              </details>
              {!s.paid && (
                <form action={setSponsorshipPaidAction}>
                  <input type="hidden" name="id" value={s.id} />
                  <input type="hidden" name="paid" value="1" />
                  <button className="btn btn-sm !bg-[#1a9a43] text-white">✓ Marcar pago</button>
                </form>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
