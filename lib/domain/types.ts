export const ROLES = ["customer", "support", "warehouse", "admin"] as const;
export type Role = (typeof ROLES)[number];

export const STATUSES = [
  "Requested",
  "Approved",
  "Rejected",
  "Escalated",
  "Received",
  "Inspected",
  "Closed",
] as const;
export type ReturnStatus = (typeof STATUSES)[number];

export const OUTCOMES = ["refund", "exchange"] as const;
export type Outcome = (typeof OUTCOMES)[number];

export const REASON_CATEGORIES = [
  "damaged",
  "wrong_item",
  "not_as_described",
  "size_or_fit",
  "changed_mind",
  "other",
] as const;
export type ReasonCategory = (typeof REASON_CATEGORIES)[number];

export const REASON_LABELS: Record<ReasonCategory, string> = {
  damaged: "Arrived damaged",
  wrong_item: "Wrong item",
  not_as_described: "Not as described",
  size_or_fit: "Size or fit",
  changed_mind: "Changed my mind",
  other: "Something else",
};

export const INSPECTIONS = ["resellable", "damaged"] as const;
export type Inspection = (typeof INSPECTIONS)[number];

export type User = { id: number; name: string; email: string; role: Role };

/** Who is asking: a logged-in user, or someone who opened one order with its lookup code. */
export type Viewer = { kind: "user"; user: User } | { kind: "guest"; orderId: number; customerId: number };

/** Ways a customer can send a parcel back. No real company is connected. */
export const CARRIERS = ["Cargo company", "Post office", "Courier pickup"] as const;
