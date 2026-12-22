// Notes, status history and special-case decisions belonging to a return.
import "server-only";
import { getDb } from "../db/client";
import type { ReturnStatus } from "../domain/types";
import type { Executor } from "./db";

type Decision = "approved" | "rejected" | "escalated";

export async function addHistory(
  row: { returnId: number; fromStatus: ReturnStatus | null; toStatus: ReturnStatus; changedBy: number },
  tx: Executor,
) {
  await tx.statusHistory.create({ data: row });
}

export async function history(returnId: number, db: Executor = getDb()) {
  const rows = await db.statusHistory.findMany({
    where: { returnId },
    include: { user: { select: { name: true } } },
    orderBy: { id: "asc" },
  });
  return rows.map((r) => ({
    id: r.id,
    from: r.fromStatus as ReturnStatus | null,
    to: r.toStatus as ReturnStatus,
    changedAt: r.changedAt,
    changedBy: r.user.name,
  }));
}

export async function addDecision(
  row: { returnId: number; decision: Decision; reason: string; decidedBy: number },
  tx: Executor,
) {
  await tx.specialDecision.create({ data: row });
}

export async function decisions(returnId: number) {
  const rows = await getDb().specialDecision.findMany({
    where: { returnId },
    include: { user: { select: { name: true } } },
    orderBy: { id: "asc" },
  });
  return rows.map((r) => ({
    id: r.id,
    decision: r.decision as Decision,
    reason: r.reason,
    createdAt: r.createdAt,
    decidedBy: r.user.name,
  }));
}

export async function addNote(row: { returnId: number; authorId: number; text: string }, db: Executor = getDb()) {
  await db.note.create({ data: row });
}

export async function notesFor(returnId: number) {
  const rows = await getDb().note.findMany({
    where: { returnId },
    include: { author: { select: { name: true } } },
    orderBy: { id: "asc" },
  });
  return rows.map((r) => ({ id: r.id, text: r.text, createdAt: r.createdAt, author: r.author.name }));
}
