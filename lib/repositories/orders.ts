import "server-only";
import type { Order } from "@prisma/client";
import { getDb } from "../db/client";
import type { Executor } from "./db";

// The app works with plain "YYYY-MM-DD" dates; Prisma returns midnight UTC.
const toOrder = (row: Order) => ({ ...row, orderDate: row.orderDate.toISOString().slice(0, 10) });

export async function findById(id: number, db: Executor = getDb()) {
  const row = await db.order.findUnique({ where: { id } });
  return row ? toOrder(row) : undefined;
}

/** Locks the order until the transaction ends, so two returns cannot take the same items. */
export async function lockById(id: number, tx: Executor) {
  // Prisma has no FOR UPDATE, so the lock is one line of SQL. The value is sent as a parameter.
  await tx.$queryRaw`SELECT id FROM orders WHERE id = ${id} FOR UPDATE`;
  return findById(id, tx);
}

export async function listByCustomer(customerId: number) {
  const rows = await getDb().order.findMany({ where: { customerId }, orderBy: { orderDate: "desc" } });
  return rows.map(toOrder);
}

export async function linesByOrder(orderId: number, db: Executor = getDb()) {
  return db.orderLine.findMany({ where: { orderId }, orderBy: { id: "asc" } });
}

/**
 * "Already returned" per order line, added up from return_lines (never stored).
 * Rejected requests do not count, also after they were closed: rejected_at stays set.
 */
export async function returnedQuantities(orderId: number, db: Executor = getDb(), exceptReturnId?: number): Promise<Map<number, number>> {
  const rows = await db.returnLine.groupBy({
    by: ["orderLineId"],
    // while a request is edited, its own items must not count against it
    where: { orderId, request: { rejectedAt: null }, returnId: { not: exceptReturnId } },
    _sum: { quantity: true },
  });
  return new Map(rows.map((r) => [r.orderLineId, r._sum.quantity ?? 0]));
}
