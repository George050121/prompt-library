// Seed script. Runs with `npm run db:seed`, and automatically after `npm run db:reset`.
// Sample prompts, folders, categories and tags come in PRO-6.
import { PrismaPg } from "@prisma/adapter-pg";
import { config } from "dotenv";

import { PrismaClient } from "../src/generated/prisma/client";

config({ path: [".env.local", ".env"], quiet: true });

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

async function main() {
  await prisma.$queryRaw`SELECT 1`;
  console.log("Connected to the database. Nothing to seed yet.");
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
