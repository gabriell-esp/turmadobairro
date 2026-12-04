import type { Metadata } from "next";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { getCurrentEvent } from "@/lib/event";
import { expireStaleOrders } from "@/lib/orders";
import { loadShirtItems } from "@/lib/shirts-data";
import { tallyShirts } from "@/lib/shirts";
import { AdminTitle, Empty, Kpi, Panel } from "@/components/admin-ui";

export const metadata: Metadata = { title: "Camisas a pedir" };
export const dynamic = "force-dynamic";

export default async function CamisasAdmin() {
  await requirePermission("dashboard.full");
  await expireStaleOrders();
  const event = await getCurrentEvent();
  const tally = event ? tallyShirts(await loadShirtItems(db, event.id)) : tallyShirts([]);
  const t = tally.total;

  return (
    <>
      <AdminTitle
        title="Camisas a pedir"
        action={<a href="/admin/camisas/pdf" className="btn btn-sm btn-red">⬇ Baixar PDF para o fornecedor</a>}
      >
        {event ? `${event.name} · ` : ""}Contagem por modelo e tamanho do que precisa ser pedido: abadás pagos mais as cortesias de patrocinadores.
      </AdminTitle>

      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi label="Total a pedir" value={String(t.toOrder)} tone="red" sub="pagos + cortesias" />
        <Kpi label="Pagos" value={String(t.paid)} tone="green" />
        <Kpi label="Cortesias" value={String(t.courtesy)} tone="gold" sub="patrocinadores" />
        <Kpi label="Aguardando pagamento" value={String(t.pending)} sub="fora da conta (conferência)" />
      </div>

      {tally.products.length === 0 ? (
        <Empty>Nenhum abadá pago ou reservado ainda.</Empty>
      ) : (
        tally.products.map((p) => (
          <Panel key={p.productId} title={p.name} className="mb-6">
            <div className="overflow-x-auto">
              <table className="table">
                <thead>
                  <tr>
                    <th>Tamanho</th>
                    <th className="text-right">Normal</th>
                    <th className="text-right">Baby Look</th>
                    <th className="text-right">Total a pedir</th>
                    <th className="text-right">Aguardando pgto</th>
                  </tr>
                </thead>
                <tbody>
                  {p.sizes.map((s) => {
                    const n = p.normal[s], b = p.baby[s];
                    return (
                      <tr key={s}>
                        <td className="font-extrabold">{s}</td>
                        <td className="text-right">{n.toOrder || "—"}</td>
                        <td className="text-right">{b.toOrder || "—"}</td>
                        <td className="text-right font-extrabold">{n.toOrder + b.toOrder}</td>
                        <td className="text-right text-muted">{n.pending + b.pending || "—"}</td>
                      </tr>
                    );
                  })}
                  <tr className="border-t-2 border-ink">
                    <td className="font-extrabold">Total do modelo</td>
                    <td className="text-right font-extrabold">{p.totalNormal.toOrder}</td>
                    <td className="text-right font-extrabold">{p.totalBaby.toOrder}</td>
                    <td className="text-right font-extrabold text-red">{p.total.toOrder}</td>
                    <td className="text-right font-bold text-muted">{p.total.pending}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-xs text-muted">Nesse modelo: {p.total.paid} pagos + {p.total.courtesy} cortesias.</p>
          </Panel>
        ))
      )}
      <p className="text-xs text-muted">Pedidos cancelados, expirados e reembolsados não contam. Reservas que ainda não foram pagas aparecem só na coluna “Aguardando pgto”.</p>
    </>
  );
}
