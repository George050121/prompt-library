// Syncs Discover's catalog from GitHub into the database in DATABASE_URL, as
// the daily cron job does in production (PRO-57):
//
//   npm run catalog:sync
//
// Reads .env.local. GITHUB_TOKEN is optional here, though production needs
// it; see .env.example. Reads public repos only, and costs nothing.

import { config } from "dotenv";

config({ path: [".env.local", ".env"], quiet: true });

async function main() {
  // Imported after the environment is loaded: the database client reads
  // DATABASE_URL when it's created.
  const { syncCatalog } = await import("@/lib/catalog/sync");
  const { prisma } = await import("@/lib/db");

  try {
    const report = await syncCatalog();
    for (const source of report.sources) {
      console.log(
        source.ok
          ? `✓ ${source.key}: ${source.items} items, ${source.copied} with their text, ${source.hidden} newly hidden`
          : `✗ ${source.key}: ${source.error}`,
      );
    }
    for (const warning of report.warnings) console.warn(`! ${warning}`);
    process.exitCode = report.ok ? 0 : 1;
  } finally {
    await prisma.$disconnect();
  }
}

void main();
