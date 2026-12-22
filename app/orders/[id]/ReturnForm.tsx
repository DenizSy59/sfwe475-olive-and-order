"use client";

import { startTransition, useActionState, useState } from "react";
import { OUTCOMES, REASON_CATEGORIES, REASON_LABELS } from "@/lib/domain/types";
import { FieldError, fieldProps, FormMessage } from "../../_components/FormMessage";
import { emptyState } from "../../_lib/form-state";
import { saveReturn, startReturn } from "./actions";

type Line = { id: number; product: string; quantity: number; remaining: number };

type Props = {
  orderId: number;
  lines: Line[];
  canReturn: boolean;
  /** Given when a waiting request is being edited. */
  edit?: { id: number; special: boolean; fields: Record<string, string> };
};

export default function ReturnForm({ orderId, lines, canReturn, edit }: Props) {
  const action = edit ? saveReturn.bind(null, edit.id) : startReturn.bind(null, orderId);
  const [state, formAction, pending] = useActionState(action, emptyState);
  // Controlled inputs: what the customer typed stays put when the server refuses the request.
  const [fields, setFields] = useState<Record<string, string>>(edit?.fields ?? { outcome: "refund", reasonCategory: "" });
  const [special, setSpecial] = useState(edit?.special ?? false);
  // A quantity above what is left drops to the limit as soon as it is typed.
  // The server checks the same rule again when the request is sent.
  const [capped, setCapped] = useState<Line | null>(null);
  const setQuantity = (line: Line, typed: string) => {
    const over = Number(typed) > line.remaining;
    setCapped(over ? line : null);
    setFields((current) => ({ ...current, [`qty-${line.id}`]: over ? String(line.remaining) : typed }));
  };
  const bind = (name: string) => ({
    id: name,
    name,
    ...fieldProps(state, name),
    value: fields[name] ?? "",
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
      setFields((current) => ({ ...current, [name]: e.target.value })),
  });

  // React 19 resets a form after its action, which emptied the reason dropdown whenever
  // the server refused a request (docs/bugs.md). Submitting through onSubmit avoids the
  // reset; `action` stays so that a click before the page has loaded still works.
  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    startTransition(() => formAction(formData));
  };

  return (
    <form action={formAction} onSubmit={submit}  noValidate>
      <FormMessage state={state} />

      <fieldset>
        <legend className="h4">Which items, and how many?</legend>
        <table className="table table-bordered">
          <tbody>
            {lines.map((line) => (
              <tr key={line.id}>
                <td>
                  <label htmlFor={`qty-${line.id}`}>
                    {line.product}
                    <span className="help-block">
                      {" "}
                      ordered {line.quantity}, can still return {line.remaining}
                    </span>
                  </label>
                </td>
                <td style={{ width: 120 }}>
                  <input {...bind(`qty-${line.id}`)} {...fieldProps(state, "lines")} className="form-control qty" type="number" min={0} max={line.remaining} onChange={(e) => setQuantity(line, e.target.value)} placeholder="0" disabled={line.remaining === 0} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </fieldset>
      {capped && (
        <p className="help-block" role="status">
          You can return at most {capped.remaining} of &quot;{capped.product}&quot;.
        </p>
      )}
      <FieldError state={state} name="lines" />

      <label htmlFor="reasonCategory">Reason</label>
      <select {...bind("reasonCategory")} className="form-control">
        <option value="">Choose a reason</option>
        {REASON_CATEGORIES.map((category) => (
          <option key={category} value={category}>
            {REASON_LABELS[category]}
          </option>
        ))}
      </select>
      <FieldError state={state} name="reasonCategory" />

      <label htmlFor="reason">Tell us more</label>
      <textarea {...bind("reason")} className="form-control" rows={3} />
      <FieldError state={state} name="reason" />

      <label htmlFor="outcome">What would you like?</label>
      <select {...bind("outcome")} className="form-control">
        {OUTCOMES.map((outcome) => (
          <option key={outcome} value={outcome}>
            {outcome === "refund" ? "Refund" : "Exchange"}
          </option>
        ))}
      </select>

      {!edit && (
        <div className="checkbox">
          <label>
            <input type="checkbox" name="special" checked={special} onChange={(e) => setSpecial(e.target.checked)} />
            Ask for a special review (something unusual happened)
          </label>
        </div>
      )}
      {edit?.special && <input type="hidden" name="special" value="on" />}
      {special && (
        <>
          <label htmlFor="explanation">What happened?</label>
          <textarea {...bind("explanation")} className="form-control" rows={3} />
          <FieldError state={state} name="explanation" />
        </>
      )}

      <button type="submit" className="btn btn-primary btn-lg" disabled={pending}>
        {pending ? "Sending…" : edit ? "Save changes" : special ? "Ask for special review" : canReturn ? "Start return" : "Try to start a return"}
      </button>
    </form>
  );
}
