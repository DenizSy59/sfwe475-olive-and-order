"use server";

import { revalidatePath } from "next/cache";
import { getViewer } from "@/lib/auth/session";
import { toFailure } from "@/lib/errors";
import * as returns from "@/lib/services/returns";
import type { FormState } from "../../../_lib/form-state";

function refresh(id: number) {
  revalidatePath(`/staff/returns/${id}`);
  revalidatePath("/staff");
  revalidatePath(`/returns/${id}`);
}

export async function changeStatus(id: number, _prev: FormState, formData: FormData): Promise<FormState> {
  const reason = String(formData.get("reason") ?? "");
  try {
    const to = formData.get("to");
    const seen = formData.get("seen") ?? undefined;
    await returns.changeStatus(await getViewer(), id, { to, reason: reason || undefined, seen });
    refresh(id);
    return { ok: true, message: `Status is now ${String(to)}.` };
  } catch (err) {
    return { ...toFailure(err), values: { reason } };
  }
}

export async function saveInspection(id: number, _prev: FormState, formData: FormData): Promise<FormState> {
  const results = [...formData.entries()]
    .filter(([key]) => key.startsWith("result-"))
    .map(([key, value]) => ({ returnLineId: Number(key.slice(7)), result: value }));
  try {
    await returns.inspect(await getViewer(), id, { results });
    refresh(id);
    return { ok: true, message: "Inspection saved." };
  } catch (err) {
    // sent back so the chosen radio buttons stay chosen after the form resets
    const values = Object.fromEntries(results.map((r) => [`result-${r.returnLineId}`, String(r.result)]));
    return { ...toFailure(err), values };
  }
}

export async function addNote(id: number, _prev: FormState, formData: FormData): Promise<FormState> {
  const text = String(formData.get("text") ?? "");
  try {
    await returns.addNote(await getViewer(), id, { text });
    refresh(id);
    return { ok: true, message: "Note added." };
  } catch (err) {
    return { ...toFailure(err), values: { text } };
  }
}
