"use client";

import { useActionState } from "react";
import { reviveAndPayAction } from "@/app/actions/pay";
import { FormMessage, SubmitButton } from "./client";

export function ReviveOrderForm({ orderId }: { orderId: string }) {
  const [state, action] = useActionState(reviveAndPayAction, null);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="id" value={orderId} />
      <FormMessage state={state} />
      <SubmitButton className="btn btn-red" pending="Reativando…">Reativar pedido e pagar</SubmitButton>
    </form>
  );
}
