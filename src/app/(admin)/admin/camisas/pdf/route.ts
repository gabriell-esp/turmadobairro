import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { can, getCurrentUser } from "@/lib/auth";
import { getCurrentEvent } from "@/lib/event";
import { audit } from "@/lib/audit";
import { loadShirtItems } from "@/lib/shirts-data";
import { tallyShirts } from "@/lib/shirts";
import { buildShirtsPdf } from "@/lib/shirts-pdf";
import { fmtDateTime } from "@/lib/format";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getCurrentUser();
  if (!user || !can(user, "dashboard.full")) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const event = await getCurrentEvent();
  if (!event) return NextResponse.json({ error: "Nenhum evento." }, { status: 404 });
  const tally = tallyShirts(await loadShirtItems(db, event.id));
  const bytes = await buildShirtsPdf({ eventName: event.name, tally, generatedAt: fmtDateTime(new Date()) });
  await audit({ id: user.id, name: user.name }, "export.pdf", "Report", undefined, { tipo: "camisas", toOrder: tally.total.toOrder });
  return new NextResponse(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="pedido-camisas-${new Date().toISOString().slice(0, 10)}.pdf"`,
      "Cache-Control": "no-store",
    },
  });
}
