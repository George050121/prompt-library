// Signed-in test users, made directly in the tests' database. GitHub is the
// only way to sign in, and tests can't use it, so each test gets a fresh user
// with a session, as if they'd just signed in with GitHub. Fresh users keep
// tests apart: they can run at the same time without seeing each other's
// prompts.
import { createHmac, randomBytes, randomUUID } from "node:crypto";

import type { Pool } from "pg";

import { authSecret, E2E_EMAIL_DOMAIN, SESSION_COOKIE } from "./settings";

export type TestUser = {
  id: string;
  name: string;
  email: string;
  /** The session cookie that signs the browser in as this user. */
  cookie: { name: string; value: string };
};

/**
 * Better Auth's signed cookie value: the session token, a dot, and the
 * token's HMAC-SHA256 under BETTER_AUTH_SECRET in base64, URL-encoded (as
 * better-call's signCookieValue makes it).
 */
export function signedSessionCookie(token: string, secret: string): string {
  const signature = createHmac("sha256", secret).update(token).digest("base64");
  return encodeURIComponent(`${token}.${signature}`);
}

export async function createTestUser(
  db: Pool,
  name = "Test User",
): Promise<TestUser> {
  const id = randomUUID();
  const email = `user-${id}@${E2E_EMAIL_DOMAIN}`;
  const token = randomBytes(24).toString("base64url");
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000);

  await db.query(
    `INSERT INTO "User" (id, name, email, "emailVerified", "createdAt", "updatedAt")
     VALUES ($1, $2, $3, true, $4, $4)`,
    [id, name, email, now],
  );
  await db.query(
    `INSERT INTO "Session" (id, "userId", token, "expiresAt", "createdAt", "updatedAt")
     VALUES ($1, $2, $3, $4, $5, $5)`,
    [randomUUID(), id, token, expiresAt, now],
  );

  return {
    id,
    name,
    email,
    cookie: {
      name: SESSION_COOKIE,
      value: signedSessionCookie(token, authSecret()),
    },
  };
}
