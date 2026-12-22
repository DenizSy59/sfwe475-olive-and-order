"use client";

import { useActionState } from "react";
import { CARRIERS } from "@/lib/domain/types";
import { FieldError, fieldProps, FormMessage } from "../../_components/FormMessage";
import { emptyState } from "../../_lib/form-state";
import { saveShipment } from "./actions";

export default function ShipForm({ id, carrier, trackingNumber }: { id: number; carrier: string; trackingNumber: string }) {
  const [state, formAction, pending] = useActionState(saveShipment.bind(null, id), emptyState);
  return (
    <form action={formAction} noValidate>
      <FormMessage state={state} />
      <label htmlFor="carrier">Sent with</label>
      <select
        key={state.values?.carrier ?? carrier}
        id="carrier"
        name="carrier"
        className="form-control"
        defaultValue={state.values?.carrier ?? carrier}
        {...fieldProps(state, "carrier")}
      >
        <option value="">Choose one</option>
        {CARRIERS.map((name) => (
          <option key={name} value={name}>
            {name}
          </option>
        ))}
      </select>
      <FieldError state={state} name="carrier" />

      <label htmlFor="trackingNumber">Tracking number</label>
      <input
        id="trackingNumber"
        name="trackingNumber"
        className="form-control"
        maxLength={40}
        defaultValue={state.values?.trackingNumber ?? trackingNumber}
        {...fieldProps(state, "trackingNumber")}
      />
      <FieldError state={state} name="trackingNumber" />

      <button type="submit" className="btn btn-primary" disabled={pending}>
        {pending ? "Saving…" : trackingNumber ? "Update tracking" : "I have sent it"}
      </button>
    </form>
  );
}
