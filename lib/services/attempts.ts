// Slows down guessing of passwords and lookup codes: 5 tries per account or order,
// then a one-minute wait. Kept in memory, which is enough for one server.
import "server-only";
import { AppError } from "../errors";

const LIMIT = 5;
const WINDOW_MS = 60_000;

const store = globalThis as unknown as { attempts?: Map<string, { count: number; until: number }> };
const attempts = (store.attempts ??= new Map());

/** Counts a try before it is checked, so guesses sent at the same moment are limited too. */
export function countAttempt(key: string, now = Date.now()) {
  // forget old entries now and then, so made-up names cannot fill the memory
  if (attempts.size > 10_000) {
    for (const [old, entry] of attempts) if (entry.until <= now) attempts.delete(old);
  }
  const entry = attempts.get(key);
  if (!entry || entry.until <= now) {
    attempts.set(key, { count: 1, until: now + WINDOW_MS });
    return;
  }
  if (entry.count >= LIMIT) throw new AppError(429, "Too many attempts. Wait a minute and try again.");
  entry.count += 1;
}

/** A correct password or code starts the count again. */
export function clearAttempts(key: string) {
  attempts.delete(key);
}
