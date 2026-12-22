import "server-only";
import { PrismaClient } from "@prisma/client";

// Kept on globalThis so hot reloading in development does not open a new pool each time.
const globalForDb = globalThis as unknown as { prisma?: PrismaClient };

export function getDb(): PrismaClient {
  if (!globalForDb.prisma) {
    if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set. Copy .env.example to .env");
    globalForDb.prisma = new PrismaClient();
  }
  return globalForDb.prisma;
}

export async function closeDb() {
  await globalForDb.prisma?.$disconnect();
  globalForDb.prisma = undefined;
}
