/**
 * Taxa do Mercado Pago repassada ao comprador.
 *
 * O Mercado Pago desconta a taxa (em %) do valor PAGO. Para o organizador receber exatamente o preço
 * dos abadás, o comprador paga `total = subtotal ÷ (1 − taxa)`; a diferença é a "taxa de pagamento".
 * Ex.: subtotal R$ 120,00 e taxa 4,98% → total R$ 126,29 (taxa R$ 6,29).
 */

export const FEE_MAX_PERCENT = 30;

/** "4,98" / "4.98" / "4,98%" → centésimos de % (498). Inválido ou fora de 0–30% → null. */
export function parseFeeBps(raw: unknown): number | null {
  const s = String(raw ?? "").trim().replace("%", "").replace(/\s/g, "").replace(",", ".");
  if (s === "") return null;
  if (!/^\d{1,2}(\.\d{1,2})?$/.test(s)) return null;
  const bps = Math.round(Number(s) * 100);
  return Number.isFinite(bps) && bps >= 0 && bps <= FEE_MAX_PERCENT * 100 ? bps : null;
}

/** Taxa (centavos) para um subtotal, dada a taxa em centésimos de %. */
export function feeForSubtotal(subtotalCents: number, bps: number): number {
  if (!(subtotalCents > 0) || !(bps > 0)) return 0;
  const total = Math.ceil((subtotalCents * 10000) / (10000 - bps));
  return total - subtotalCents;
}

export const bpsToPercentText = (bps: number) => (bps / 100).toFixed(2).replace(".", ",");
