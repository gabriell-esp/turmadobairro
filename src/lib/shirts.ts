import { SIZES } from "./validators";

/** Um abadá ativo, já com o status do pedido a que pertence. */
export type ShirtItem = {
  productId: string;
  productName: string;
  size: string;
  babyLook: boolean;
  courtesy: boolean;
  orderStatus: "PAID" | "PENDING";
};

/** Quantidades de um tamanho. `toOrder` = pagos + cortesias (o que de fato será produzido). */
export type Cell = { paid: number; courtesy: number; pending: number; toOrder: number };

export type ProductTally = {
  productId: string;
  name: string;
  /** Só os tamanhos que aparecem, em ordem de PP a XXG. */
  sizes: string[];
  normal: Record<string, Cell>;
  baby: Record<string, Cell>;
  totalNormal: Cell;
  totalBaby: Cell;
  total: Cell;
};

export type ShirtTally = { products: ProductTally[]; total: Cell };

const empty = (): Cell => ({ paid: 0, courtesy: 0, pending: 0, toOrder: 0 });

function add(c: Cell, it: ShirtItem) {
  if (it.orderStatus === "PAID") {
    if (it.courtesy) c.courtesy++; else c.paid++;
    c.toOrder++;
  } else {
    c.pending++; // aguardando pagamento: só para conferência, não entra no "a pedir"
  }
}

function sum(a: Cell, b: Cell): Cell {
  return { paid: a.paid + b.paid, courtesy: a.courtesy + b.courtesy, pending: a.pending + b.pending, toOrder: a.toOrder + b.toOrder };
}

/**
 * Contabilidade de camisas para o fornecedor: por modelo, tamanho e Baby Look.
 * "A pedir" = abadás de pedidos PAGOS (inclui as cortesias de patrocinadores, que também são produzidas).
 * Pedidos aguardando pagamento aparecem à parte, só para conferência.
 */
export function tallyShirts(items: ShirtItem[]): ShirtTally {
  const byProduct = new Map<string, ProductTally>();
  for (const it of items) {
    let p = byProduct.get(it.productId);
    if (!p) {
      p = { productId: it.productId, name: it.productName, sizes: [], normal: {}, baby: {}, totalNormal: empty(), totalBaby: empty(), total: empty() };
      byProduct.set(it.productId, p);
    }
    const side = it.babyLook ? p.baby : p.normal;
    const cell = (side[it.size] ??= empty());
    add(cell, it);
    if (!p.normal[it.size]) p.normal[it.size] = empty();
    if (!p.baby[it.size]) p.baby[it.size] = empty();
  }
  const order = (s: string) => {
    const i = (SIZES as readonly string[]).indexOf(s);
    return i < 0 ? 999 : i;
  };
  const products = [...byProduct.values()].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  let grand = empty();
  for (const p of products) {
    p.sizes = [...new Set([...Object.keys(p.normal), ...Object.keys(p.baby)])].sort((a, b) => order(a) - order(b) || a.localeCompare(b));
    for (const s of p.sizes) {
      p.totalNormal = sum(p.totalNormal, p.normal[s]);
      p.totalBaby = sum(p.totalBaby, p.baby[s]);
    }
    p.total = sum(p.totalNormal, p.totalBaby);
    grand = sum(grand, p.total);
  }
  return { products, total: grand };
}
