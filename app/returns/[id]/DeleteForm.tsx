"use client";

import { useActionState } from "react";
import { FormMessage } from "../../_components/FormMessage";
import { emptyState } from "../../_lib/form-state";
import { removeRequest } from "./actions";

export default function DeleteForm({ id }: { id: number }) {
  const [state, formAction, pending] = useActionState(removeRequest.bind(null, id), emptyState);
  return (
    // opening it first is the "are you sure?" step
    <details>
      <summary className="btn btn-default">Delete request</summary>
      <form action={formAction}>
        <FormMessage state={state} />
        <p>Delete return {id}? This cannot be undone.</p>
        <button type="submit" className="btn btn-danger" disabled={pending}>
          {pending ? "Deleting…" : "Yes, delete it"}
        </button>
      </form>
    </details>
  );
}
