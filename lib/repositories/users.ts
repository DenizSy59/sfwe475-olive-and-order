import "server-only";
import { getDb } from "../db/client";
import type { Role } from "../domain/types";

export async function findByEmail(email: string) {
  const row = await getDb().user.findUnique({ where: { email } });
  // the database only allows these roles (CHECK constraint)
  return row ? { ...row, role: row.role as Role } : undefined;
}
