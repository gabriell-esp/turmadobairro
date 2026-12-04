import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { can, requireStaff } from "@/lib/auth";
import { decryptCpf } from "@/lib/crypto";
import { orderCode } from "@/lib/format";
import { formatPhone, maskCpf, onlyDigits } from "@/lib/validators";
import { AdminTitle } from "@/components/admin-ui";
import { OrderEditForm } from "@/components/order-edit-form";

export const metadata: Metadata = { title: "Editar pedido" };
export const dynamic = "force-dynamic";

export default async function EditarPedido({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireStaff();
  const { id } = await params;
  const order = await db.order.findUnique({ where: { id }, include: { items: { include: { product: true }, orderBy: { createdAt: "asc" } } } });
  if (!order) notFound();
  const organizer = can(user, "orders.all");
  if (!can(user, "orders.edit") || (!organizer && order.sellerId !== user.id)) notFound();
  const editable = organizer ? order.status === "PENDING" || order.status === "PAID" : order.status === "PENDING";
  if (!editable) redirect(`/admin/pedidos/${id}?err=${encodeURIComponent(organizer ? "Só é possível editar pedidos pendentes ou pagos." : "Vendedores só podem editar pedidos que ainda aguardam pagamento. Peça a um organizador.")}`);

  const manual = order.source === "SELLER";
  return (
    <>
      <AdminTitle title={`Editar pedido ${orderCode(order.number)}`} action={<Link href={`/admin/pedidos/${order.id}`} className="btn btn-sm btn-white">← Voltar ao pedido</Link>}>
        Corrija o que estiver errado. Deixe o CPF em branco para manter o atual. Tudo o que mudar fica registrado nas observações do pedido.
      </AdminTitle>
      <OrderEditForm
        init={{
          orderId: order.id,
          manual,
          organizer,
          paid: order.status === "PAID",
          buyerName: order.buyerName,
          buyerPhone: order.buyerPhone ? formatPhone(order.buyerPhone) : "",
          buyerEmail: order.buyerEmail ?? "",
          items: order.items.map((i) => ({
            id: i.id,
            productName: i.product.name,
            sizes: i.product.sizes,
            allowBabyLook: i.product.allowBabyLook,
            ownerName: i.ownerName,
            cpfMasked: i.ownerCpfEnc ? maskCpf(decryptCpf(i.ownerCpfEnc)) : "",
            birth: i.ownerBirthDate ? i.ownerBirthDate.toISOString().slice(0, 10) : "",
            size: i.size,
            babyLook: i.babyLook,
            guardianName: i.guardianName ?? "",
            price: (i.priceCents / 100).toFixed(2).replace(".", ","),
            allowDup: i.ownerNameKey === null,
            delivered: !!i.deliveredAt,
            hasCpf: !!i.ownerCpfEnc,
            courtesy: i.courtesy,
            sponsorName: i.sponsorName ?? "",
          })),
        }}
      />
    </>
  );
}
