import { createHash, randomBytes } from "node:crypto";

// Invite link tokens, made and hashed on the server (see ./links for the
// link's path, which the browser needs too). The link carries a random token;
// the database keeps only its SHA-256, so the link can't be read back from it.

/** How long an invite link works. */
export const INVITE_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;

/** 32 random bytes in base64url: 43 characters. */
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export function newInviteToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashInviteToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Whether a value from a URL could be a token at all. */
export function isInviteToken(value: string): boolean {
  return TOKEN_PATTERN.test(value);
}
