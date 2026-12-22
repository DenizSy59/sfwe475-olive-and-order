"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getViewer } from "@/lib/auth/session";
import { toFailure } from "@/lib/errors";
import { createReturn, updateReturn } from "@/lib/services/returns";
import type { FormState } from "../../_lib/form-state";

function readForm(formData: FormData) {
  const text = (name: string) => String(formData.get(name) ?? "");
  // one "qty-<orderLineId>" field per item; an empty box means 0
  const lines = [...formData.keys()]
    .filter((key) => key.startsWith("qty-"))
    .map((key) => ({ orderLineId: Number(key.slice(4)), quantity: Number(text(key) || 0) }));

  return {
      lines,
      outcome: text("outcome"),
      reasonCategory: text("reasonCategory"),
      reason: text("reason"),
      special: formData.get("special") === "on",
      explanation: text("explanation") || undefined,
  };
}

export async function startReturn(orderId: number, _prev: FormState, formData: FormData): Promise<FormState> {
  let returnId: number;
  try {
    const created = await createReturn(await getViewer(), { orderId, ...readForm(formData) });
    returnId = created.id;
  } catch (err) {
    return toFailure(err);
  }
  revalidatePath(`/orders/${orderId}`);
  revalidatePath("/staff");
  redirect(`/returns/${returnId}?new=1`);
}

export async function saveReturn(returnId: number, _prev: FormState, formData: FormData): Promise<FormState> {
  try {
    const { orderId } = await updateReturn(await getViewer(), returnId, readForm(formData));
    revalidatePath(`/orders/${orderId}`);
    revalidatePath(`/returns/${returnId}`);
    revalidatePath("/staff");
  } catch (err) {
    return toFailure(err);
  }
  redirect(`/returns/${returnId}?saved=1`);
}
