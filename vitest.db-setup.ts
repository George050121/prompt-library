// Runs once before the "db" test project: makes sure the test database exists
// and has the latest migrations. See vitest.config.mts.
import { execFileSync } from "node:child_process";

import { PrismaPg } from "@prisma/adapter-pg";

import { PrismaClient } from "./src/generated/prisma/client";

export default async function setup() {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) {
    throw new Error(
      "Database tests need DATABASE_URL (or TEST_DATABASE_URL). Copy .env.example to .env.local and run `npm run db:start`.",
    );
  }

  const target = new URL(url);
  const name = decodeURIComponent(target.pathname.slice(1));
  // Never run tests against a database that isn't clearly meant for them.
  if (!/^[a-z0-9_]+_test$/.test(name)) {
    throw new Error(
      `Refusing to run database tests on "${name}": its name must end in "_test".`,
    );
  }

  const adminUrl = new URL(url);
  adminUrl.pathname = "/postgres";
  const admin = new PrismaClient({
    adapter: new PrismaPg({ connectionString: adminUrl.toString() }),
  });
  try {
    const [row] = await admin.$queryRaw<{ exists: boolean }[]>`
      SELECT EXISTS (SELECT 1 FROM pg_database WHERE datname = ${name}) AS "exists"`;
    if (!row?.exists) {
      // The name was checked above, so it's safe to put in the statement.
      await admin.$executeRawUnsafe(`CREATE DATABASE "${name}"`);
    }
  } finally {
    await admin.$disconnect();
  }

  execFileSync("npx", ["prisma", "migrate", "deploy"], {
    env: { ...process.env, DATABASE_URL: url },
    stdio: "pipe",
  });
}
