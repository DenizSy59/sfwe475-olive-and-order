import "server-only";
import type { Prisma } from "@prisma/client";
import { getDb } from "../db/client";

/** The shared client, or the client of the running transaction. */
export type Executor = Prisma.TransactionClient;

/** Runs several repository calls as one transaction: all of them save, or none. */
export function inTransaction<T>(work: (tx: Executor) => Promise<T>): Promise<T> {
  return getDb().$transaction(work);
}
