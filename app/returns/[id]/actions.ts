"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getViewer } from "@/lib/auth/session";
import { toFailure } from "@/lib/errors";
import { deleteReturn, sendBack } from "@/lib/services/returns";
import type { FormState } from "../../_lib/form-state";

export async function saveShipment(returnId: number, _prev: FormState, formData: FormData): Promise<FormState> {
  const values = {
    carrier: String(formData.get("carrier") ?? ""),
    trackingNumber: String(formData.get("trackingNumber") ?? ""),
  };
  try {
    await sendBack(await getViewer(), returnId, values);
    revalidatePath(`/returns/${returnId}`);
    revalidatePath(`/staff/returns/${returnId}`);
    return { ok: true, message: "Thank you. We are waiting for your parcel." };
  } catch (err) {
    return { ...toFailure(err), values };
  }
}

export async function removeRequest(returnId: number): Promise<FormState> {
  let orderId: number;
  try {
    ({ orderId } = await deleteReturn(await getViewer(), returnId));
    revalidatePath(`/orders/${orderId}`);
    revalidatePath("/staff");
  } catch (err) {
    return toFailure(err);
  }
  redirect(`/orders/${orderId}?deleted=${returnId}`);
}
