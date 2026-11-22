// Prisma CLI configuration (migrate, generate, studio, seed).
// Prisma 7.10 looks for `prisma7.config.ts` first, so keep this file name.
import { config } from "dotenv";
import { defineConfig } from "prisma/config";

// Prisma doesn't load env files on its own. Read the same files Next.js uses
// locally; values in .env.local win over .env, and real env vars win over both.
config({ path: [".env.local", ".env"], quiet: true });

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    url: process.env["DATABASE_URL"],
  },
});
