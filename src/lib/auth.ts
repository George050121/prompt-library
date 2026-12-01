import "server-only";

import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";

import { createDefaultCategories } from "@/lib/categories/service";
import { prisma } from "@/lib/db";
import { authBaseURL } from "@/lib/deploy";

// Better Auth server config. It also reads BETTER_AUTH_SECRET and BETTER_AUTH_URL
// from the environment. Sessions are stored in the database (the Session table).
export const auth = betterAuth({
  // BETTER_AUTH_URL, except on Vercel previews (see authBaseURL).
  baseURL: authBaseURL(process.env),
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  socialProviders: {
    github: {
      clientId: process.env.GITHUB_CLIENT_ID as string,
      clientSecret: process.env.GITHUB_CLIENT_SECRET as string,
    },
  },
  // New users start with the default categories (PRO-22).
  databaseHooks: {
    user: {
      create: {
        after: async (user) => {
          await createDefaultCategories(user.id);
        },
      },
    },
  },
  // Off by default in Better Auth; set explicitly so it's clear nothing is sent.
  telemetry: { enabled: false },
  // nextCookies lets server actions set auth cookies. It must stay last in this list.
  plugins: [nextCookies()],
});
