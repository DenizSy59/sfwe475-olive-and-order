import "server-only";
import { getDb } from "../db/client";
import type { Executor } from "./db";

export async function get(key: string, db: Executor = getDb()) {
  const row = await db.setting.findUnique({ where: { key } });
  return row?.value;
}

export async function set(key: string, value: string) {
  await getDb().setting.upsert({ where: { key }, create: { key, value }, update: { value } });
}
