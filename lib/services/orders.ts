import "server-only";
import { AppError } from "../errors";
import { addDays, isInsideWindow, todayIso, windowMessage } from "../domain/eligibility";
import type { Viewer } from "../domain/types";
import * as ordersRepo from "../repositories/orders";
import * as returnsRepo from "../repositories/returns";
import { IdSchema } from "../schemas";
import { requireOrderOwner, requireRole, requireViewer } from "./access";
import { getWindowDays } from "./settings";

export async function listMyOrders(viewer: Viewer | null) {
  const user = requireRole(viewer, "customer");
  return ordersRepo.listByCustomer(user.id);
}

export async function getOrderForViewer(viewer: Viewer | null, rawId: unknown) {
  requireViewer(viewer);
  const id = IdSchema.safeParse(rawId);
  const order = id.success ? await ordersRepo.findById(id.data) : undefined;
  if (!order) throw new AppError(404, "That order does not exist.");
  requireOrderOwner(viewer, order);

  const [lines, returned, returns, windowDays, specialApproved] = await Promise.all([
    ordersRepo.linesByOrder(order.id),
    ordersRepo.returnedQuantities(order.id),
    returnsRepo.listForOrder(order.id),
    getWindowDays(),
    returnsRepo.hasApprovedSpecial(order.id),
  ]);
  const insideWindow = isInsideWindow(order.orderDate, windowDays, todayIso());

  return {
    // the lookup code is left out on purpose: the page does not need it
    id: order.id,
    orderDate: order.orderDate,
    lastReturnDay: addDays(order.orderDate, windowDays),
    lines: lines.map((line) => ({
      id: line.id,
      product: line.product,
      quantity: line.quantity,
      remaining: line.quantity - (returned.get(line.id) ?? 0),
    })),
    returns: returns.map((r) => ({ id: r.id, status: r.status, createdAt: r.createdAt })),
    waiting: returns.find((r) => returnsRepo.WAITING.includes(r.status)),
    canReturn: insideWindow || specialApproved,
    specialApproved,
    windowMessage: windowMessage(order.orderDate, windowDays),
  };
}
