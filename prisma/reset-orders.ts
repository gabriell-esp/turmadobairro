/**
 * ZERA os pedidos do banco (uso único, ex.: antes de abrir as vendas de verdade).
 *
 * Apaga: todos os pedidos e seus abadás, os eventos de pagamento, os links de pagamento criados para pedidos
 * e as mensagens de WhatsApp dos pedidos (confirmação / link). Reinicia a numeração (próximo pedido = TB-00001).
 * Mantém: produtos, evento, usuários e equipe, galeria, patrocínios, configurações, sacolas, mensagens de senha
 * e links de pagamento avulsos.
 *
 * NÃO TEM COMO DESFAZER. Faça um backup antes (veja o DEPLOY.md). Sem a confirmação, só mostra o que seria apagado.
 *
 *   docker compose exec app npx tsx prisma/reset-orders.ts                       # só mostra a contagem
 *   docker compose exec -e CONFIRMAR=APAGAR app npx tsx prisma/reset-orders.ts   # apaga de verdade
 */
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();

async function main() {
  const where = { orderId: { not: null } } as const;
  const counts = {
    pedidos: await db.order.count(),
    abadas: await db.orderItem.count(),
    eventosDePagamento: await db.paymentEvent.count({ where }),
    linksDePedidos: await db.paymentLink.count({ where }),
    mensagensDePedidos: await db.whatsAppMessage.count({ where }),
  };
  console.log("Banco:", (process.env.DATABASE_URL ?? "").replace(/:\/\/[^@]*@/, "://***@"));
  console.log("Isto será apagado:", counts);

  if (process.env.CONFIRMAR !== "APAGAR") {
    console.log("\nNada foi apagado. Para apagar de verdade, rode de novo com CONFIRMAR=APAGAR (veja o topo deste arquivo).");
    return;
  }

  await db.$transaction([
    db.paymentEvent.deleteMany({ where }),
    db.paymentLink.deleteMany({ where }),
    db.whatsAppMessage.deleteMany({ where }),
    db.orderItem.deleteMany({}),
    db.order.deleteMany({}),
  ]);
  // numeração volta ao início (TB-00001)
  await db.$executeRawUnsafe(`ALTER SEQUENCE "Order_number_seq" RESTART WITH 1`);
  console.log("\n✔ Pedidos zerados. O próximo pedido será o TB-00001.");
}

main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => db.$disconnect());
