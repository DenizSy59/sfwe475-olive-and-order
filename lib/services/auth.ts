import "server-only";
import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { AppError } from "../errors";
import type { Viewer } from "../domain/types";
import * as ordersRepo from "../repositories/orders";
import * as sessionsRepo from "../repositories/sessions";
import * as usersRepo from "../repositories/users";
import { LoginSchema, LookupSchema, parseInput } from "../schemas";
import { clearAttempts, countAttempt } from "./attempts";

const scryptAsync = (password: string, salt: string, length: number) =>
  new Promise<Buffer>((resolve, reject) =>
    scrypt(password, salt, length, (err, key) => (err ? reject(err) : resolve(key))),
  );
export const SESSION_HOURS = 8;
// Checked when the email is unknown, so both wrong answers take the same time.
const NO_USER_HASH = `scrypt$${"0".repeat(32)}$${"0".repeat(128)}`;

export async function verifyPassword(password: string, stored: string) {
  const [, salt, hash] = stored.split("$");
  if (!salt || !hash) return false;
  const expected = Buffer.from(hash, "hex");
  const actual = await scryptAsync(password, salt, expected.length);
  return timingSafeEqual(actual, expected);
}

// Only a hash of the token is stored, so a leaked sessions table cannot be replayed.
const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

async function startSession(owner: { userId: number } | { orderId: number }) {
  const token = randomBytes(32).toString("base64url");
  await sessionsRepo.create({
    tokenHash: hashToken(token),
    expiresAt: new Date(Date.now() + SESSION_HOURS * 3600_000),
    ...owner,
  });
  return token;
}

export async function login(input: unknown) {
  const { email, password } = parseInput(LoginSchema, input);
  countAttempt(`login:${email}`);
  const user = await usersRepo.findByEmail(email);
  // same message for both cases, so nobody can find out which emails exist
  const matches = await verifyPassword(password, user?.passwordHash ?? NO_USER_HASH);
  if (!user || !matches) {
    throw new AppError(401, "Wrong email or password.");
  }
  clearAttempts(`login:${email}`);
  return { token: await startSession({ userId: user.id }), role: user.role };
}

export async function openWithLookupCode(input: unknown) {
  const { orderId, lookupCode } = parseInput(LookupSchema, input);
  countAttempt(`code:${orderId}`);
  const order = await ordersRepo.findById(orderId);
  if (!order || !sameText(order.lookupCodeHash, hashLookupCode(lookupCode))) {
    throw new AppError(401, "The order number or lookup code is wrong.");
  }
  clearAttempts(`code:${orderId}`);
  return { token: await startSession({ orderId: order.id }), orderId: order.id };
}

/** The same hash the database migration made: SHA-256 of the upper-case code. */
export function hashLookupCode(code: string) {
  return createHash("sha256").update(code.trim().toUpperCase()).digest("hex");
}

function sameText(a: string, b: string) {
  const left = createHash("sha256").update(a).digest();
  const right = createHash("sha256").update(b).digest();
  return timingSafeEqual(left, right);
}

export async function viewerFromToken(token: string | undefined): Promise<Viewer | null> {
  if (!token) return null;
  const row = await sessionsRepo.findActive(hashToken(token));
  if (!row) return null;
  const { userId, name, email, role, orderId, orderCustomerId } = row;
  if (userId !== null && name !== null && email !== null && role !== null) {
    return { kind: "user", user: { id: userId, name, email, role } };
  }
  if (orderId !== null && orderCustomerId !== null) {
    return { kind: "guest", orderId, customerId: orderCustomerId };
  }
  return null;
}

export async function endSession(token: string) {
  await sessionsRepo.remove(hashToken(token));
}
