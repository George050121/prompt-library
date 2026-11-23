// How long deleted prompts stay in the trash. Plain values with no
// dependencies, so the server and the browser share them.

/** Days a deleted prompt stays in the trash before it's deleted for good. */
export const TRASH_DAYS = 30;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Prompts deleted before this time have been in the trash too long. */
export function trashCutoff(now: Date = new Date()): Date {
  return new Date(now.getTime() - TRASH_DAYS * DAY_MS);
}

/** When a prompt deleted at `deletedAt` is deleted for good. */
export function purgeDate(deletedAt: Date): Date {
  return new Date(deletedAt.getTime() + TRASH_DAYS * DAY_MS);
}

/** Whole days until a prompt deleted at `deletedAt` is deleted for good, at least 1. */
export function daysUntilPurge(
  deletedAt: Date,
  now: Date = new Date(),
): number {
  const left = purgeDate(deletedAt).getTime() - now.getTime();
  return Math.max(1, Math.ceil(left / DAY_MS));
}
