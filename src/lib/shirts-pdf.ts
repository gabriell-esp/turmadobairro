import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import type { ShirtTally } from "./shirts";

const W = 595.28; // A4
const H = 841.89;
const M = 40;

/** PDF do pedido de camisas para o fornecedor (A4, uma tabela por modelo). Só texto — fontes padrão do PDF. */
export async function buildShirtsPdf(opts: { eventName: string; tally: ShirtTally; generatedAt: string }): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const navy = rgb(0.04, 0.16, 0.32);
  const grey = rgb(0.4, 0.4, 0.4);
  const line = rgb(0.8, 0.8, 0.8);

  let page: PDFPage = pdf.addPage([W, H]);
  let y = H - M;

  const text = (t: string, x: number, size: number, f: PDFFont = font, color = rgb(0, 0, 0)) => page.drawText(t, { x, y, size, font: f, color });
  const right = (t: string, xRight: number, size: number, f: PDFFont = font) => page.drawText(t, { x: xRight - f.widthOfTextAtSize(t, size), y, size, font: f });
  const ensure = (need: number) => {
    if (y - need < M + 20) {
      page = pdf.addPage([W, H]);
      y = H - M;
    }
  };

  text("Pedido de camisas (abadas)", M, 20, bold, navy);
  y -= 22;
  text(`${opts.eventName}  -  Turma do Bairro`, M, 11, font, grey);
  y -= 14;
  text(`Gerado em ${opts.generatedAt}`, M, 9, font, grey);
  y -= 26;

  const t = opts.tally.total;
  text("TOTAL A PEDIR", M, 9, bold, grey);
  y -= 22;
  text(String(t.toOrder), M, 26, bold, navy);
  text(`${t.paid} pagos + ${t.courtesy} cortesias de patrocinadores`, M + 70, 11);
  y -= 16;
  if (t.pending > 0) {
    text(`Fora da conta: ${t.pending} abada(s) em pedidos ainda aguardando pagamento (conferencia).`, M, 9, font, grey);
    y -= 14;
  }
  y -= 8;

  // colunas da tabela
  const cols = [
    { h: "Tamanho", x: M, w: 90, align: "left" as const },
    { h: "Normal", x: M + 90, w: 80, align: "right" as const },
    { h: "Baby Look", x: M + 170, w: 90, align: "right" as const },
    { h: "TOTAL A PEDIR", x: M + 260, w: 120, align: "right" as const },
    { h: "Aguardando pgto", x: M + 380, w: 135, align: "right" as const },
  ];
  const cell = (t: string, c: (typeof cols)[number], f: PDFFont = font, size = 10) =>
    c.align === "left" ? text(t, c.x, size, f) : right(t, c.x + c.w, size, f);

  if (opts.tally.products.length === 0) {
    text("Nenhum abada pago ate o momento.", M, 11, font, grey);
  }

  for (const p of opts.tally.products) {
    ensure(70 + p.sizes.length * 18);
    y -= 6;
    text(p.name, M, 14, bold, navy);
    y -= 8;
    page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 1, color: navy });
    y -= 14;
    for (const c of cols) cell(c.h, c, bold, 8.5);
    y -= 6;
    page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.5, color: line });
    y -= 13;
    for (const s of p.sizes) {
      const n = p.normal[s]!;
      const b = p.baby[s]!;
      cell(s, cols[0], bold);
      cell(n.toOrder ? String(n.toOrder) : "-", cols[1]);
      cell(b.toOrder ? String(b.toOrder) : "-", cols[2]);
      cell(String(n.toOrder + b.toOrder), cols[3], bold);
      const pend = n.pending + b.pending;
      cell(pend ? String(pend) : "-", cols[4], font);
      y -= 5;
      page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.3, color: line });
      y -= 13;
    }
    cell("Total do modelo", cols[0], bold);
    cell(String(p.totalNormal.toOrder), cols[1], bold);
    cell(String(p.totalBaby.toOrder), cols[2], bold);
    cell(String(p.total.toOrder), cols[3], bold, 12);
    cell(String(p.total.pending), cols[4], bold);
    y -= 26;
  }

  ensure(50);
  y -= 6;
  text("Total a pedir = abadas de pedidos pagos + cortesias de patrocinadores (tambem sao produzidas).", M, 8.5, font, grey);
  y -= 12;
  text("Pedidos aguardando pagamento nao entram na conta; aparecem so para conferencia.", M, 8.5, font, grey);

  return pdf.save();
}
