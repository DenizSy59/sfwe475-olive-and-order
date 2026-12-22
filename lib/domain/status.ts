// Every allowed status change lives here and nowhere else (FR-14, rule R4).
import type { ReturnStatus, Role } from "./types";

type Transition = { from: ReturnStatus; to: ReturnStatus; role: Role; specialOnly?: boolean };

export const TRANSITIONS: readonly Transition[] = [
  { from: "Requested", to: "Approved", role: "support" },
  { from: "Requested", to: "Rejected", role: "support" },
  { from: "Requested", to: "Escalated", role: "support", specialOnly: true },
  { from: "Escalated", to: "Approved", role: "admin" },
  { from: "Escalated", to: "Rejected", role: "admin" },
  { from: "Approved", to: "Received", role: "warehouse" },
  // the administrator undoes an approval given by mistake, before the items arrive
  { from: "Approved", to: "Requested", role: "admin" },
  { from: "Received", to: "Inspected", role: "warehouse" },
  { from: "Inspected", to: "Closed", role: "support" },
  { from: "Rejected", to: "Closed", role: "support" },
];

export type TransitionCheck = { ok: true } | { ok: false; status: 403 | 409; message: string };

export function checkTransition(
  from: ReturnStatus,
  to: ReturnStatus,
  role: Role,
  isSpecialCase: boolean,
): TransitionCheck {
  const rule = TRANSITIONS.find((t) => t.from === from && t.to === to);
  if (!rule) {
    return { ok: false, status: 409, message: `A request cannot go from ${from} to ${to}.` };
  }
  if (rule.specialOnly && !isSpecialCase) {
    return { ok: false, status: 409, message: "Only special cases can be escalated." };
  }
  if (rule.role !== role) {
    return { ok: false, status: 403, message: `Only the ${rule.role} role can do this.` };
  }
  return { ok: true };
}

export function nextStatuses(from: ReturnStatus, role: Role, isSpecialCase: boolean): ReturnStatus[] {
  return TRANSITIONS.filter(
    (t) => t.from === from && t.role === role && (!t.specialOnly || isSpecialCase),
  ).map((t) => t.to);
}
