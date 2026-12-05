import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { blindIndex, decrypt, encrypt, hashPassword, verifyPassword } from "@/lib/crypto";
import { isMercadoPagoUrl, resolveBuyerPhone, ageOn, formatCpf, isFullName, isValidCpf, maskCpf, nameKey, normalizePhone, parseBirthDate, validatePassword } from "@/lib/validators";
import { parsePriceCents, parseCustomSizes, sortSizes } from "@/lib/validators";
import { isHexColor } from "@/components/shirt-art";
import { excludedPaymentTypes, parsePayMethods, verifyWebhookSignature } from "@/lib/mercadopago";
import { parseWppNumber } from "@/lib/wpp";
import { LOGO_PLACEMENTS, centsToInput, deltaPct, matchSponsorName, placementLabel, splitSponsorNames, summarize } from "@/lib/sponsors";
import { csvCell } from "@/lib/csv";
import { bpsToPercentText, feeForSubtotal, parseFeeBps } from "@/lib/fees";
import { tallyShirts, type ShirtItem } from "@/lib/shirts";
import { buildShirtsPdf } from "@/lib/shirts-pdf";
import { findInternalDuplicates } from "@/lib/orders";
import { safeNext } from "@/lib/auth-pure";

describe("CPF", () => {
  it("valida CPFs reais e rejeita inválidos", () => {
    expect(isValidCpf("529.982.247-25")).toBe(true);
    expect(isValidCpf("52998224725")).toBe(true);
    expect(isValidCpf("111.111.111-11")).toBe(false);
    expect(isValidCpf("529.982.247-24")).toBe(false);
    expect(isValidCpf("123")).toBe(false);
  });
  it("formata e mascara", () => {
    expect(formatCpf("52998224725")).toBe("529.982.247-25");
    expect(maskCpf("52998224725")).toBe("***.982.247-**");
  });
});

describe("nome / telefone / datas", () => {
  it("exige nome completo", () => {
    expect(isFullName("João")).toBe(false);
    expect(isFullName("João da Silva")).toBe(true);
    expect(isFullName("J0ão Silva")).toBe(false);
  });
  it("nameKey ignora acento, caixa e espaços", () => {
    expect(nameKey("  JOÃO   da  Silva ")).toBe(nameKey("joao da silva"));
  });
  it("normaliza telefone BR", () => {
    expect(normalizePhone("(49) 99999-1234")).toBe("5549999991234");
    expect(normalizePhone("+55 49 3333-1234")).toBe("554933331234");
    expect(normalizePhone("123")).toBeNull();
    expect(normalizePhone("(49) 89999-1234")).toBeNull();
  });
  it("valida data de nascimento e idade", () => {
    expect(parseBirthDate("2000-02-30")).toBeNull();
    expect(parseBirthDate("2999-01-01")).toBeNull();
    const b = parseBirthDate("2000-06-15")!;
    expect(ageOn(b, new Date("2026-06-14T12:00:00Z"))).toBe(25);
    expect(ageOn(b, new Date("2026-06-15T12:00:00Z"))).toBe(26);
  });
  it("política de senha", () => {
    expect(validatePassword("abc")).not.toBeNull();
    expect(validatePassword("Senha12")).not.toBeNull(); // 7 caracteres
    expect(validatePassword("Senha123")).toBeNull(); // 8 caracteres
    expect(validatePassword("somenteletras")).not.toBeNull();
    expect(validatePassword("Senha12345")).not.toBeNull(); // senha comum
    expect(validatePassword("Bloco2027Kerb")).toBeNull();
  });
});

describe("WhatsApp na finalização", () => {
  it("usa o digitado, normalizado", () => {
    expect(resolveBuyerPhone("(49) 99999-1234", null)).toEqual({ phone: "5549999991234" });
    expect(resolveBuyerPhone("(49) 99999-1234", "5511988887777")).toEqual({ phone: "5549999991234" }); // troca só no pedido
  });
  it("em branco, usa o da conta", () => {
    expect(resolveBuyerPhone("  ", "5549999991234")).toEqual({ phone: "5549999991234" });
  });
  it("sem número na conta e em branco, pede o número", () => {
    const r = resolveBuyerPhone("", null);
    expect(r.phone).toBeNull();
    expect(r.error).toMatch(/Informe seu WhatsApp/);
  });
  it("recusa número inválido", () => {
    const r = resolveBuyerPhone("123", "5549999991234"); // digitou errado: não cai no da conta
    expect(r.phone).toBeNull();
    expect(r.error).toMatch(/inválido/);
  });
});

describe("número do WhatsApp conectado", () => {
  it("lê o wid em texto ou objeto", () => {
    expect(parseWppNumber("5549999991234@c.us")).toBe("5549999991234");
    expect(parseWppNumber({ user: "5549999991234", server: "c.us", _serialized: "5549999991234@c.us" })).toBe("5549999991234");
    expect(parseWppNumber({ user: "554933331234" })).toBe("554933331234");
  });
  it("recusa valor vazio ou estranho", () => {
    expect(parseWppNumber(null)).toBeNull();
    expect(parseWppNumber(undefined)).toBeNull();
    expect(parseWppNumber("abc@c.us")).toBeNull();
    expect(parseWppNumber("123@c.us")).toBeNull();
  });
});

describe("patrocínios", () => {
  it("tem exatamente os locais combinados, na ordem", () => {
    expect(LOGO_PLACEMENTS.map((p) => p.label)).toEqual(["Costas", "Frente", "Manga Direita", "Manga Esquerda", "Banner", "Outro"]);
    expect(placementLabel("RIGHT_SLEEVE")).toBe("Manga Direita");
    expect(placementLabel("XYZ")).toBe("XYZ");
  });
  it("converte centavos para o campo de valor e de volta", () => {
    expect(centsToInput(150000)).toBe("1500,00");
    expect(centsToInput(0)).toBe("0,00");
    expect(parsePriceCents(centsToInput(123456))).toBe(123456);
  });
});

describe("patrocínios: totais e comparativo", () => {
  const items = [
    { valueCents: 100000, paid: true, logoPlacement: "BACK" },
    { valueCents: 50000, paid: false, logoPlacement: "BACK" },
    { valueCents: 0, paid: true, logoPlacement: "BANNER" },
  ];
  it("separa recebido e a receber, conta trocas e agrupa por local", () => {
    const s = summarize(items);
    expect(s).toMatchObject({ count: 3, totalCents: 150000, paidCents: 100000, pendingCents: 50000, inKind: 1, paidCount: 2 });
    expect(s.byPlacement.BACK).toEqual({ count: 2, cents: 150000 });
    expect(s.byPlacement.BANNER).toEqual({ count: 1, cents: 0 });
    expect(s.byPlacement.FRONT).toEqual({ count: 0, cents: 0 });
  });
  it("lista vazia zera tudo", () => {
    expect(summarize([])).toMatchObject({ count: 0, totalCents: 0, paidCents: 0, pendingCents: 0 });
  });
  it("variação percentual sobre o ano anterior", () => {
    expect(deltaPct(150, 100)).toBe(50);
    expect(deltaPct(80, 100)).toBe(-20);
    expect(deltaPct(100, 100)).toBe(0);
    expect(deltaPct(100, 0)).toBeNull();
  });
});

describe("criptografia", () => {
  it("cifra/decifra e não repete o texto cifrado", () => {
    const a = encrypt("52998224725"), b = encrypt("52998224725");
    expect(a).not.toBe(b);
    expect(decrypt(a)).toBe("52998224725");
    expect(a).not.toContain("52998224725");
  });
  it("detecta adulteração (GCM)", () => {
    const a = encrypt("segredo");
    const raw = Buffer.from(a.slice(3), "base64"); raw[raw.length - 1] ^= 1;
    expect(() => decrypt("v1:" + raw.toString("base64"))).toThrow();
  });
  it("índice cego é determinístico", () => {
    expect(blindIndex("123")).toBe(blindIndex("123"));
    expect(blindIndex("123")).not.toBe(blindIndex("124"));
  });
  it("hash de senha verifica", async () => {
    const h = await hashPassword("Senha1234");
    expect(await verifyPassword("Senha1234", h)).toBe(true);
    expect(await verifyPassword("senha1234", h)).toBe(false);
  });
});

describe("webhook Mercado Pago", () => {
  const sign = (id: string, reqId: string, ts: string) =>
    `ts=${ts},v1=${createHmac("sha256", "segredo-de-teste").update(`id:${id};request-id:${reqId};ts:${ts};`).digest("hex")}`;
  it("aceita assinatura válida e rejeita adulterada", () => {
    expect(verifyWebhookSignature({ signatureHeader: sign("123", "req-1", "1700000000"), requestId: "req-1", dataId: "123" })).toBe(true);
    expect(verifyWebhookSignature({ signatureHeader: sign("123", "req-1", "1700000000"), requestId: "req-1", dataId: "124" })).toBe(false);
    expect(verifyWebhookSignature({ signatureHeader: "ts=1,v1=abc", requestId: "r", dataId: "1" })).toBe(false);
    expect(verifyWebhookSignature({ signatureHeader: null, requestId: null, dataId: "1" })).toBe(false);
  });
});

describe("CSV / redirect seguros", () => {
  it("neutraliza fórmulas", () => {
    expect(csvCell("=HYPERLINK(\"x\")")).toBe("\"'=HYPERLINK(\"\"x\"\")\"");
    expect(csvCell("+55")).toBe("'+55");
    expect(csvCell("normal")).toBe("normal");
  });
  it("safeNext bloqueia open redirect", () => {
    expect(safeNext("/loja")).toBe("/loja");
    expect(safeNext("//evil.com")).toBe("/minha-conta");
    expect(safeNext("https://evil.com")).toBe("/minha-conta");
    expect(safeNext(String.raw`/\evil.com`)).toBe("/minha-conta");
  });
});

describe("duplicidade interna da sacola", () => {
  it("acusa CPF e nome repetidos", () => {
    const r = findInternalDuplicates([
      { cpf: "529.982.247-25", name: "João Silva" },
      { cpf: "52998224725", name: "Maria Souza" },
      { cpf: "11144477735", name: "joao  SILVA" },
    ]);
    expect(r.get(1)?.cpf).toBe(true);
    expect(r.get(2)?.name).toBe(true);
    expect(r.has(0)).toBe(false);
  });
});

describe("links externos do Mercado Pago", () => {
  it("aceita só hosts oficiais em https", () => {
    expect(isMercadoPagoUrl("https://www.mercadopago.com.br/checkout/v1/redirect?pref_id=1")).toBe(true);
    expect(isMercadoPagoUrl("https://mpago.la/2abc")).toBe(true);
    expect(isMercadoPagoUrl("https://mercadopago.com.evil.net/x")).toBe(false);
    expect(isMercadoPagoUrl("https://mercadopago.com@evil.net/")).toBe(false);
    expect(isMercadoPagoUrl("http://www.mercadopago.com.br/x")).toBe(false);
    expect(isMercadoPagoUrl("javascript:alert(1)")).toBe(false);
    expect(isMercadoPagoUrl("https://evilmercadopago.com/")).toBe(false);
  });
});

describe("formas de pagamento do link", () => {
  const ids = (m: Parameters<typeof excludedPaymentTypes>[0]) => excludedPaymentTypes(m).map((x) => x.id);
  it("Pix e cartão: só tira boleto", () => {
    expect(ids("ALL")).toEqual(["ticket"]);
  });
  it("somente Pix: tira cartões e boleto, mas mantém bank_transfer (Pix)", () => {
    expect(ids("PIX")).toContain("credit_card");
    expect(ids("PIX")).toContain("debit_card");
    expect(ids("PIX")).not.toContain("bank_transfer");
  });
  it("somente cartão: tira Pix e boleto, mas mantém os cartões", () => {
    expect(ids("CARD")).toContain("bank_transfer");
    expect(ids("CARD")).not.toContain("credit_card");
    expect(ids("CARD")).not.toContain("debit_card");
  });
  it("valor desconhecido vira ALL", () => {
    expect(parsePayMethods("xyz")).toBe("ALL");
    expect(parsePayMethods(undefined)).toBe("ALL");
    expect(parsePayMethods("PIX")).toBe("PIX");
  });
});

describe("cor da ilustração do abadá", () => {
  it("só aceita #rrggbb", () => {
    expect(isHexColor("#1478d6")).toBe(true);
    expect(isHexColor("#FFF")).toBe(false);
    expect(isHexColor("red")).toBe(false);
    expect(isHexColor("#12345g")).toBe(false);
    expect(isHexColor('" onload="x')).toBe(false);
    expect(isHexColor(null)).toBe(false);
  });
});

describe("preço digitado", () => {
  it("entende os formatos brasileiros", () => {
    expect(parsePriceCents("120")).toBe(12000);
    expect(parsePriceCents("120,5")).toBe(12050);
    expect(parsePriceCents("120,50")).toBe(12050);
    expect(parsePriceCents("120.50")).toBe(12050);
    expect(parsePriceCents("1.200,00")).toBe(120000);
    expect(parsePriceCents("1.200")).toBe(120000);
    expect(parsePriceCents("R$ 99,90")).toBe(9990);
  });
  it("rejeita lixo e vazio", () => {
    expect(parsePriceCents("")).toBeNull();
    expect(parsePriceCents("abc")).toBeNull();
    expect(parsePriceCents("12,345")).toBeNull();
    expect(parsePriceCents("-5")).toBeNull();
  });
});

describe("taxa repassada ao comprador", () => {
  it("lê o percentual digitado", () => {
    expect(parseFeeBps("4,98")).toBe(498);
    expect(parseFeeBps("4.98%")).toBe(498);
    expect(parseFeeBps("0")).toBe(0);
    expect(parseFeeBps("30")).toBe(3000);
    expect(parseFeeBps("31")).toBeNull();
    expect(parseFeeBps("abc")).toBeNull();
    expect(parseFeeBps("")).toBeNull();
    expect(parseFeeBps("-1")).toBeNull();
    expect(bpsToPercentText(498)).toBe("4,98");
  });
  it("o comprador paga preço ÷ (1 − taxa): depois do desconto do Mercado Pago sobra o preço cheio", () => {
    const fee = feeForSubtotal(12000, 498);
    const total = 12000 + fee;
    expect(total).toBe(12629); // R$ 126,29
    expect(total - Math.round((total * 498) / 10000)).toBeGreaterThanOrEqual(12000 - 1);
    expect(feeForSubtotal(12000, 0)).toBe(0);
    expect(feeForSubtotal(0, 498)).toBe(0);
  });
});

describe("contagem de camisas", () => {
  const it0 = (p: Partial<ShirtItem>): ShirtItem => ({ productId: "a", productName: "Abadá", size: "M", babyLook: false, courtesy: false, orderStatus: "PAID", ...p });
  it("soma pagos + cortesias como 'a pedir' e separa os pendentes", () => {
    const r = tallyShirts([
      it0({}), it0({}), it0({ size: "G" }),
      it0({ babyLook: true, size: "P" }),
      it0({ courtesy: true }), it0({ courtesy: true, size: "G" }),
      it0({ orderStatus: "PENDING" }), it0({ orderStatus: "PENDING", size: "PP" }),
    ]);
    expect(r.total).toMatchObject({ paid: 4, courtesy: 2, pending: 2, toOrder: 6 });
    const p = r.products[0];
    expect(p.sizes).toEqual(["PP", "P", "M", "G"]);
    expect(p.normal.M).toMatchObject({ paid: 2, courtesy: 1, pending: 1, toOrder: 3 });
    expect(p.baby.P.toOrder).toBe(1);
    expect(p.normal.PP.toOrder).toBe(0);
    expect(p.total.toOrder).toBe(6);
  });
  it("sem abadás devolve tudo zerado e o PDF é gerado", async () => {
    const r = tallyShirts([]);
    expect(r.total.toOrder).toBe(0);
    const pdf = await buildShirtsPdf({ eventName: "Teste", tally: r, generatedAt: "01/01/2027 10:00" });
    expect(Buffer.from(pdf.slice(0, 5)).toString()).toBe("%PDF-");
    const filled = await buildShirtsPdf({ eventName: "Kerbfest Ipira 2027", tally: tallyShirts([it0({}), it0({ courtesy: true, babyLook: true, size: "GG" })]), generatedAt: "01/01/2027 10:00" });
    expect(filled.length).toBeGreaterThan(1500);
  });
});

describe("tamanhos personalizados", () => {
  it("lê tamanhos digitados, em maiúsculas e sem repetir", () => {
    expect(parseCustomSizes("2, 4;6\n 8 , 4, g3 ,")).toEqual({ sizes: ["2", "4", "6", "8", "G3"] });
    expect(parseCustomSizes("").sizes).toEqual([]);
  });
  it("recusa tamanho longo ou com caractere inválido", () => {
    expect(parseCustomSizes("MUITO GRANDE DEMAIS").error).toMatch(/longo/);
    expect(parseCustomSizes("G<script>").error).toMatch(/inv/);
  });
  it("ordena: padrão primeiro, depois números em ordem e texto", () => {
    expect(sortSizes(["10", "XXG", "2", "G3", "M", "PP", "4"])).toEqual(["PP", "M", "XXG", "2", "4", "10", "G3"]);
  });
});

describe("patrocinadores na cortesia", () => {
  const rows = [
    { name: "Mercado Central", year: 2027 }, { name: "Padaria Sol", year: 2026 }, { name: "mercado  central", year: 2026 },
    { name: "Açougue Boi", year: 2027 }, { name: "Padaria Sol", year: 2027 }, { name: "Loja Velha", year: 2025 },
  ];
  it("separa a edição atual dos outros anos, sem repetir", () => {
    expect(splitSponsorNames(rows, 2027)).toEqual({ current: ["Açougue Boi", "Mercado Central", "Padaria Sol"], other: ["Loja Velha"] });
    expect(splitSponsorNames(rows, null).current).toEqual([]);
  });
  it("acha o nome cadastrado ignorando acento e maiúscula", () => {
    const names = rows.map((r) => r.name);
    expect(matchSponsorName(names, "acougue  BOI")).toBe("Açougue Boi");
    expect(matchSponsorName(names, "Outro")).toBeNull();
    expect(matchSponsorName(names, "  ")).toBeNull();
  });
});
