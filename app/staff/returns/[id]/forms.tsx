"use client";

import { useActionState } from "react";
import type { Inspection, ReturnStatus } from "@/lib/domain/types";
import { FieldError, fieldProps, FormMessage } from "../../../_components/FormMessage";
import { emptyState } from "../../../_lib/form-state";
import { addNote, changeStatus, saveInspection } from "./actions";

const BUTTON_LABELS: Partial<Record<ReturnStatus, string>> = {
  Requested: "Undo approval",
  Approved: "Approve",
  Rejected: "Reject",
  Escalated: "Escalate to administrator",
  Received: "Mark items received",
  Closed: "Close request",
};

export function StatusForm({ id, seen, next, needsReason }: { id: number; seen: number; next: ReturnStatus[]; needsReason: boolean }) {
  const [state, formAction, pending] = useActionState(changeStatus.bind(null, id), emptyState);
  return (
    <form action={formAction}>
      <FormMessage state={state} />
      {/* lets the server refuse a decision made on a page from before the customer's edit */}
      <input type="hidden" name="seen" value={seen} />
      {needsReason && next.length> 0 && (
        <>
          <label htmlFor="reason">Reason or note for this decision</label>
          <textarea id="reason" name="reason" className="form-control" {...fieldProps(state, "reason")} rows={2} defaultValue={state.values?.reason} />
          <FieldError state={state} name="reason" />
        </>
      )}
      <div className="btn-toolbar">
        {next.map((to) => (
          <button key={to} type="submit" name="to" value={to} disabled={pending} className={`btn ${to === "Rejected" ? "btn-danger" : to === "Requested" ? "btn-warning" : "btn-success"}`}>
            {BUTTON_LABELS[to] ?? to}
          </button>
        ))}
      </div>
    </form>
  );
}

export function InspectionForm({
  id,
  lines,
}: {
  id: number;
  lines: { id: number; product: string; quantity: number; inspection: Inspection | null }[];
}) {
  const [state, formAction, pending] = useActionState(saveInspection.bind(null, id), emptyState);
  return (
    <form action={formAction}>
      <FormMessage state={state} />
      {lines.map((line) => (
        <fieldset key={line.id} className="form-group">
          <legend className="h5">
            {line.quantity} × {line.product}
          </legend>
          <label className="radio-inline">
            <input
              type="radio"
              name={`result-${line.id}`}
              value="resellable"
              required
              defaultChecked={state.values?.[`result-${line.id}`] === "resellable"}
            />{" "}
            Resellable
          </label>
          <label className="radio-inline">
            <input
              type="radio"
              name={`result-${line.id}`}
              value="damaged"
              defaultChecked={state.values?.[`result-${line.id}`] === "damaged"}
            />{" "}
            Damaged
          </label>
        </fieldset>
      ))}
      <button type="submit" className="btn btn-primary" disabled={pending}>
        Save inspection
      </button>
    </form>
  );
}

export function NoteForm({ id }: { id: number }) {
  const [state, formAction, pending] = useActionState(addNote.bind(null, id), emptyState);
  return (
    <form action={formAction}>
      <FormMessage state={state} />
      <label htmlFor="text">New internal note</label>
      <textarea id="text" name="text" className="form-control" {...fieldProps(state, "text")} rows={2} defaultValue={state.values?.text} />
      <FieldError state={state} name="text" />
      <button type="submit" className="btn btn-default" disabled={pending}>
        Add note
      </button>
    </form>
  );
}
