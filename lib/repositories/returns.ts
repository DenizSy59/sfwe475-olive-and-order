import "server-only";
import type { ReturnRequest } from "@prisma/client";
import { getDb } from "../db/client";
import type { Inspection, Outcome, ReasonCategory, ReturnStatus } from "../domain/types";
import type { Executor } from "./db";

// The database only allows these values (CHECK constraints), so the text columns can be narrowed.
const toRequest = (row: ReturnRequest) => ({
  ...row,
  status: row.status as ReturnStatus,
  outcome: row.outcome as Outcome,
  reasonCategory: row.reasonCategory as ReasonCategory,
});

/** Statuses in which nobody has decided yet. */
export const WAITING: readonly ReturnStatus[] = ["Requested", "Escalated"];

type NewRequest = {
  orderId: number;
  reason: string;
  reasonCategory: ReasonCategory;
  outcome: Outcome;
  isSpecialCase: boolean;
  customerExplanation: string | null | undefined;
};

export async function create(request: NewRequest, lines: { orderLineId: number; quantity: number }[], tx: Executor) {
  const row = await tx.returnRequest.create({ data: request });
  await tx.returnLine.createMany({ data: lines.map((l) => ({ ...l, returnId: row.id, orderId: row.orderId })) });
  return toRequest(row);
}

/** Replaces what the customer filled in, items included. */
export async function update(
  id: number,
  orderId: number,
  request: Omit<NewRequest, "orderId" | "isSpecialCase">,
  lines: { orderLineId: number; quantity: number }[],
  tx: Executor,
) {
  await tx.returnRequest.update({ where: { id }, data: request });
  await tx.returnLine.deleteMany({ where: { returnId: id } });
  await tx.returnLine.createMany({ data: lines.map((l) => ({ ...l, returnId: id, orderId })) });
}

/** The request of this order that still waits for a decision, if there is one. */
export async function findWaiting(orderId: number, db: Executor = getDb()) {
  const row = await db.returnRequest.findFirst({ where: { orderId, status: { in: [...WAITING] } }, orderBy: { id: "desc" } });
  return row ? toRequest(row) : undefined;
}

export async function findById(id: number, db: Executor = getDb()) {
  const row = await db.returnRequest.findUnique({
    where: { id },
    include: { order: { include: { customer: { select: { name: true } } } } },
  });
  if (!row) return undefined;
  const { order, ...request } = row;
  return {
    request: toRequest(request),
    customerId: order.customerId,
    orderDate: order.orderDate.toISOString().slice(0, 10),
    customerName: order.customer.name,
  };
}

export async function lockById(id: number, tx: Executor) {
  await tx.$queryRaw`SELECT id FROM return_requests WHERE id = ${id} FOR UPDATE`;
  const row = await tx.returnRequest.findUnique({ where: { id } });
  return row ? toRequest(row) : undefined;
}

export async function setStatus(id: number, status: ReturnStatus, tx: Executor) {
  // undefined leaves rejected_at as it was
  const rejectedAt = status === "Rejected" ? new Date() : undefined;
  await tx.returnRequest.update({ where: { id }, data: { status, rejectedAt } });
}

/** Removes a request and everything that belongs to it. */
export async function remove(id: number, tx: Executor) {
  const where = { returnId: id };
  await tx.note.deleteMany({ where });
  await tx.statusHistory.deleteMany({ where });
  await tx.specialDecision.deleteMany({ where });
  await tx.returnLine.deleteMany({ where });
  await tx.returnRequest.delete({ where: { id } });
}

export async function setShipment(id: number, shipment: { carrier: string; trackingNumber: string }, tx: Executor) {
  await tx.returnRequest.update({ where: { id }, data: { ...shipment, shippedAt: new Date() } });
}

export async function lines(returnId: number, db: Executor = getDb()) {
  const rows = await db.returnLine.findMany({
    where: { returnId },
    include: { orderLine: { select: { product: true } } },
    orderBy: { id: "asc" },
  });
  return rows.map((r) => ({
    id: r.id,
    orderLineId: r.orderLineId,
    product: r.orderLine.product,
    quantity: r.quantity,
    inspection: r.inspection as Inspection | null,
  }));
}

export async function setInspection(returnLineId: number, inspection: Inspection, tx: Executor) {
  await tx.returnLine.update({ where: { id: returnLineId }, data: { inspection } });
}

export async function listForOrder(orderId: number) {
  const rows = await getDb().returnRequest.findMany({ where: { orderId }, orderBy: { id: "desc" } });
  return rows.map(toRequest);
}

/** One page of the staff queue, newest first, plus the total for the pager. */
export async function listQueue({ page, pageSize, status, search }: { page: number; pageSize: number; status?: ReturnStatus; search?: string }) {
  // digits (with or without "#") are an order number, anything else is part of a customer's name
  const digits = search?.replace(/^#/, "") ?? "";
  const match = !search
    ? {}
    : /^\d{1,9}$/.test(digits)
      ? { orderId: Number(digits) }
      : { order: { customer: { name: { contains: search, mode: "insensitive" as const } } } };
  const where = { ...(status ? { status } : {}), ...match };
  const [rows, total] = await Promise.all([
    getDb().returnRequest.findMany({
      where,
      include: { order: { select: { customer: { select: { name: true } } } } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: pageSize,
      skip: (page - 1) * pageSize,
    }),
    getDb().returnRequest.count({ where }),
  ]);
  const items = rows.map((r) => ({
    id: r.id,
    orderId: r.orderId,
    status: r.status as ReturnStatus,
    isSpecialCase: r.isSpecialCase,
    outcome: r.outcome as Outcome,
    createdAt: r.createdAt,
    customerName: r.order.customer.name,
  }));
  return { items, total };
}

/** Has support or the administrator approved a special case for this order? (rule R3) */
export async function hasApprovedSpecial(orderId: number, db: Executor = getDb()) {
  const row = await db.specialDecision.findFirst({
    where: { decision: "approved", request: { orderId } },
    select: { id: true },
  });
  return row !== null;
}

export async function reasonCounts(from: Date, to: Date) {
  const rows = await getDb().returnRequest.groupBy({
    by: ["reasonCategory"],
    where: { createdAt: { gte: from, lt: to } },
    _count: { _all: true },
    orderBy: [{ _count: { reasonCategory: "desc" } }, { reasonCategory: "asc" }],
  });
  return rows.map((r) => ({ category: r.reasonCategory as ReasonCategory, total: r._count._all }));
}
