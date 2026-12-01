import type { BetterAuthOptions } from "better-auth";

// How the app behaves on Vercel, where it's deployed (see docs/deploy.md).
// Plain functions of the environment, so they can be tested. Imported with
// relative paths by scripts/vercel-build.ts, so it imports nothing with @/.

type Env = Record<string, string | undefined>;

/** Where Vercel's build should apply migrations, or why it should stop. */
export type MigrationPlan =
  | {
      ok: true;
      environment: "production" | "preview";
      /** The connection string for `prisma migrate deploy`. */
      databaseUrl: string;
      /** Where that is, such as "ep-cool-name-123.us-east-2.aws.neon.tech/neondb". No password. */
      target: string;
    }
  | { ok: false; message: string };

/** The value of PREVIEW_DATABASE that says previews have their own database. */
export const SEPARATE_PREVIEW_DATABASE = "separate";

/**
 * Which database a build on Vercel applies migrations to.
 *
 * Migrations need a direct connection, since they hold a lock that a pooled
 * connection can drop. Neon's integration sets DATABASE_URL to its pooled
 * address, for the app, and DATABASE_URL_UNPOOLED to the direct one.
 *
 * A preview build migrates only once PREVIEW_DATABASE is "separate", which
 * says previews have a database of their own, such as Neon's branch for each
 * preview. Without that, a pull request's migrations could change the
 * production database before anyone merged it.
 */
export function migrationPlan(env: Env): MigrationPlan {
  const environment = env.VERCEL_ENV;
  if (environment !== "production" && environment !== "preview") {
    return {
      ok: false,
      message:
        "This build step runs on Vercel, for production and preview deployments. " +
        "To apply migrations to another database, run `npm run db:deploy`.",
    };
  }

  if (
    environment === "preview" &&
    env.PREVIEW_DATABASE?.trim() !== SEPARATE_PREVIEW_DATABASE
  ) {
    return {
      ok: false,
      message:
        "Stopped before changing any database. Preview deployments need a database " +
        "of their own, so a pull request's migrations and code never reach the " +
        "production data. Turn on Neon's database branch for each preview, then set " +
        `PREVIEW_DATABASE to "${SEPARATE_PREVIEW_DATABASE}" for Preview in Vercel. ` +
        "See docs/deploy.md.",
    };
  }

  const databaseUrl =
    env.DATABASE_URL_UNPOOLED?.trim() || env.DATABASE_URL?.trim();
  if (!databaseUrl) {
    return {
      ok: false,
      message:
        environment === "production"
          ? "DATABASE_URL isn't set for production. Connect the database to the " +
            "Vercel project, then redeploy. See docs/deploy.md."
          : "DATABASE_URL isn't set for this preview. With Neon's database branch " +
            "for each preview turned on, Neon sets it for every preview " +
            "deployment. See docs/deploy.md.",
    };
  }

  const target = databaseTarget(databaseUrl);
  if (!target) {
    // Never echo the value: it holds the database password.
    return {
      ok: false,
      message:
        "The database connection string isn't a valid postgres:// or " +
        "postgresql:// URL. Copy it again from the database host.",
    };
  }
  return { ok: true, environment, databaseUrl, target };
}

/** "host/database" from a connection string, leaving out the password. */
function databaseTarget(databaseUrl: string): string | undefined {
  try {
    const url = new URL(databaseUrl);
    if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") {
      return undefined;
    }
    if (!url.hostname) return undefined;
    const database = url.pathname.replace(/^\//, "");
    return database ? `${url.hostname}/${database}` : url.hostname;
  } catch {
    return undefined;
  }
}

/**
 * Better Auth's base URL, which its sign-in redirects and cookies are built
 * from.
 *
 * Production, and running locally: undefined, so Better Auth uses
 * BETTER_AUTH_URL.
 *
 * A Vercel preview deployment has addresses no one knows in advance: one for
 * the deployment and one for its git branch. Each request uses the address it
 * came to, and only those two are trusted, so sign-in works on either. A
 * request to any other address, such as a domain added to the preview later,
 * gets the branch's address: pages still load, signed out, and sign-in from
 * there is refused.
 */
export function authBaseURL(env: Env): BetterAuthOptions["baseURL"] {
  if (env.VERCEL_ENV !== "preview") return undefined;
  const hosts = [env.VERCEL_BRANCH_URL, env.VERCEL_URL]
    .map((host) => host?.trim())
    .filter((host): host is string => !!host);
  if (hosts.length === 0) return undefined;
  return {
    allowedHosts: [...new Set(hosts)],
    fallback: `https://${hosts[0]}`,
    protocol: "https",
  };
}
