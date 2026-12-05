/** Locais onde a logomarca do patrocinador pode aparecer (valores iguais ao enum LogoPlacement do banco). */
export const LOGO_PLACEMENTS = [
  { value: "BACK", label: "Costas" },
  { value: "FRONT", label: "Frente" },
  { value: "RIGHT_SLEEVE", label: "Manga Direita" },
  { value: "LEFT_SLEEVE", label: "Manga Esquerda" },
  { value: "BANNER", label: "Banner" },
  { value: "OTHER", label: "Outro" },
] as const;

export type LogoPlacementValue = (typeof LOGO_PLACEMENTS)[number]["value"];

export const PLACEMENT_VALUES = LOGO_PLACEMENTS.map((p) => p.value) as [LogoPlacementValue, ...LogoPlacementValue[]];

export const placementLabel = (v: string) => LOGO_PLACEMENTS.find((p) => p.value === v)?.label ?? v;

/** Centavos → "1500,00" (para preencher o campo de valor ao editar). */
export const centsToInput = (cents: number) => (cents / 100).toFixed(2).replace(".", ",");

type SponsorLike = { valueCents: number; paid: boolean; logoPlacement: string };

export type SponsorSummary = {
  count: number;
  totalCents: number; // soma de todos os valores
  paidCents: number; // já recebido
  pendingCents: number; // a receber
  inKind: number; // lançados sem valor (só troca)
  paidCount: number;
  byPlacement: Record<string, { count: number; cents: number }>;
};

/** Totais de uma lista de patrocínios (de um único ano). */
export function summarize(items: SponsorLike[]): SponsorSummary {
  const s: SponsorSummary = { count: items.length, totalCents: 0, paidCents: 0, pendingCents: 0, inKind: 0, paidCount: 0, byPlacement: {} };
  for (const p of LOGO_PLACEMENTS) s.byPlacement[p.value] = { count: 0, cents: 0 };
  for (const i of items) {
    s.totalCents += i.valueCents;
    if (i.paid) { s.paidCents += i.valueCents; s.paidCount++; } else s.pendingCents += i.valueCents;
    if (i.valueCents === 0) s.inKind++;
    const b = (s.byPlacement[i.logoPlacement] ??= { count: 0, cents: 0 });
    b.count++; b.cents += i.valueCents;
  }
  return s;
}

/** Variação percentual de `cur` sobre `prev` (arredondada); nulo quando não há base de comparação. */
export function deltaPct(cur: number, prev: number): number | null {
  if (prev <= 0) return null;
  return Math.round(((cur - prev) / prev) * 100);
}

/** Chave de comparação de nomes de patrocinador (sem acento, sem diferença de maiúscula/espaço). */
const sponsorKey = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toLowerCase();

/** Nomes distintos dos patrocinadores cadastrados: os da edição atual e, à parte, os de outros anos. */
export function splitSponsorNames(rows: { name: string; year: number }[], year?: number | null): { current: string[]; other: string[] } {
  const cur = new Map<string, string>();
  const oth = new Map<string, string>();
  for (const r of rows) {
    const k = sponsorKey(r.name);
    if (!k) continue;
    (year != null && r.year === year ? cur : oth).set(k, r.name.trim().replace(/\s+/g, " "));
  }
  for (const k of cur.keys()) oth.delete(k); // quem já está na edição atual não repete em "outros anos"
  const sort = (m: Map<string, string>) => [...m.values()].sort((x, y) => x.localeCompare(y, "pt-BR"));
  return { current: sort(cur), other: sort(oth) };
}

/** Acha, entre os cadastrados, o nome que corresponde ao informado (ignora acento e maiúscula). */
export function matchSponsorName(names: string[], typed: string): string | null {
  const k = sponsorKey(typed);
  return k ? (names.find((n) => sponsorKey(n) === k)?.trim() ?? null) : null;
}
