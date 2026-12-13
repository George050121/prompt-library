import "server-only";

import { PrismaPg } from "@prisma/adapter-pg";

import { PrismaClient } from "@/generated/prisma/client";
import { withVerifyFull } from "@/lib/database-url";

function createPrismaClient() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error(
      "DATABASE_URL is not set. Copy .env.example to .env.local and start the database with `npm run db:start`.",
    );
  }
  return new PrismaClient({
    adapter: new PrismaPg({
      connectionString: withVerifyFull(connectionString),
    }),
  });
}

// In development, Next.js re-evaluates modules on every hot reload. Keep one client
// on globalThis so we don't open a new connection pool each time.
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
