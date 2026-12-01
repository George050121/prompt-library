// Where the end-to-end tests run, shared by playwright.config.ts and the
// test helpers. Nothing here is a real secret.

/** The app under test, a production build on its own port. */
export const E2E_PORT = 3100;
export const E2E_BASE_URL = `http://localhost:${E2E_PORT}`;

/** A stand-in for the Claude API (see fake-claude.mjs). */
export const FAKE_CLAUDE_PORT = 3199;

/** Better Auth's session cookie on http://localhost. */
export const SESSION_COOKIE = "better-auth.session_token";

/** Test users' emails end with this, so they're easy to find and remove. */
export const E2E_EMAIL_DOMAIN = "e2e.test";

/**
 * The tests' own database, named after the dev one with "_e2e" added
 * (prompt_library_e2e), so they never touch your library. Set
 * E2E_DATABASE_URL to use a different one; its name must end in "_e2e".
 */
export function e2eDatabaseUrl(): string {
  const url =
    process.env.E2E_DATABASE_URL ?? deriveFrom(process.env.DATABASE_URL);
  const name = decodeURIComponent(new URL(url).pathname.slice(1));
  if (!/^[a-z0-9_]+_e2e$/.test(name)) {
    throw new Error(
      `Refusing to run end-to-end tests on "${name}": its name must end in "_e2e".`,
    );
  }
  return url;
}

function deriveFrom(databaseUrl: string | undefined): string {
  if (!databaseUrl) {
    throw new Error(
      "End-to-end tests need DATABASE_URL (or E2E_DATABASE_URL). Copy .env.example to .env.local and run `npm run db:start`.",
    );
  }
  const url = new URL(databaseUrl);
  url.pathname = `/${url.pathname.replace(/^\//, "") || "postgres"}_e2e`;
  return url.toString();
}

/** Signs sessions; the app under test uses the same one. */
export function authSecret(): string {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret) {
    throw new Error(
      "End-to-end tests need BETTER_AUTH_SECRET, the same as the app's. Set it in .env.local.",
    );
  }
  return secret;
}
