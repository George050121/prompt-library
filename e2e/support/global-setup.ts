// Runs once before the end-to-end tests: makes sure the tests' database exists
// with the latest migrations, removes the users earlier runs left behind
// (and with them, everything they made), and writes Discover's catalog.
import { execFileSync } from "node:child_process";

import { Client } from "pg";

import { seedCatalog } from "./catalog";
import { E2E_EMAIL_DOMAIN, e2eDatabaseUrl } from "./settings";

export default async function globalSetup() {
  const url = e2eDatabaseUrl();
  const name = decodeURIComponent(new URL(url).pathname.slice(1));

  const adminUrl = new URL(url);
  adminUrl.pathname = "/postgres";
  const admin = new Client({ connectionString: adminUrl.toString() });
  await admin.connect();
  try {
    const { rowCount } = await admin.query(
      "SELECT 1 FROM pg_database WHERE datname = $1",
      [name],
    );
    if (!rowCount) {
      // The name was checked by e2eDatabaseUrl, so it's safe in the statement.
      await admin.query(`CREATE DATABASE "${name}"`);
    }
  } finally {
    await admin.end();
  }

  execFileSync("npx", ["prisma", "migrate", "deploy"], {
    env: { ...process.env, DATABASE_URL: url },
    stdio: "pipe",
  });

  const db = new Client({ connectionString: url });
  await db.connect();
  try {
    // Their prompts, folders, sessions and the rest go with them.
    await db.query(`DELETE FROM "User" WHERE email LIKE $1`, [
      `%@${E2E_EMAIL_DOMAIN}`,
    ]);
    await seedCatalog(db);
  } finally {
    await db.end();
  }
}
