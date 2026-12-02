// Which folders are open in the sidebar, kept in a cookie so the server renders
// the tree the way the user left it, with no flash of closed folders on load.
// Shared by the server, which reads it, and the sidebar, which writes it.

export const OPEN_FOLDERS_COOKIE = "open_folders";

// Folder IDs are letters, digits, hyphens and underscores, so they need no
// escaping. Anything else is skipped.
const SAFE_ID = /^[\w-]+$/;
const SEPARATOR = ".";
// Cookies hold about 4 KB. Past this, the folders opened longest ago are dropped.
const MAX_LENGTH = 3000;

/** The open folder IDs in a cookie value. */
export function parseOpenFolders(value: string | undefined): string[] {
  if (!value) return [];
  return [...new Set(value.split(SEPARATOR).filter((id) => SAFE_ID.test(id)))];
}

/** A cookie value for these open folders, oldest first. */
export function serializeOpenFolders(ids: Iterable<string>): string {
  const safe = [...new Set(ids)].filter((id) => SAFE_ID.test(id));
  let value = safe.join(SEPARATOR);
  while (value.length > MAX_LENGTH && safe.length > 0) {
    safe.shift();
    value = safe.join(SEPARATOR);
  }
  return value;
}

/**
 * The open folders with one tree's replaced. The sidebar has a tree for each
 * library, and each saves its own: `forget` are the folders that tree has a
 * say over (its own, and ones it had open that are gone), and `open` are the
 * ones open in it now. Other trees' folders are kept as they are.
 */
export function replaceOpenFolders(
  saved: string[],
  forget: Iterable<string>,
  open: Iterable<string>,
): string[] {
  const gone = new Set(forget);
  return [...saved.filter((id) => !gone.has(id)), ...open];
}

/** Saves the open folders in the cookie, for a year. Browser only. */
export function saveOpenFolders(ids: Iterable<string>) {
  const maxAge = 60 * 60 * 24 * 365;
  document.cookie = `${OPEN_FOLDERS_COOKIE}=${serializeOpenFolders(ids)}; path=/; max-age=${maxAge}; samesite=lax`;
}

/** The open folders saved in the cookie now. Browser only. */
export function readOpenFolders(): string[] {
  const prefix = `${OPEN_FOLDERS_COOKIE}=`;
  const entry = document.cookie
    .split("; ")
    .find((cookie) => cookie.startsWith(prefix));
  return parseOpenFolders(entry?.slice(prefix.length));
}
