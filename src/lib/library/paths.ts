// Where a library's pages are: the user's own at the top level, a
// workspace's under /workspaces/[id]. Shared by the server and the browser.

/** A library's list of prompts. */
export function libraryPath(workspaceId: string | null): string {
  return workspaceId === null ? "/" : `/workspaces/${workspaceId}`;
}

/** A library's trash. */
export function trashPath(workspaceId: string | null): string {
  return workspaceId === null ? "/trash" : `/workspaces/${workspaceId}/trash`;
}

/** A library's prompts that aren't in any folder. */
export function unfiledPath(workspaceId: string | null): string {
  return workspaceId === null
    ? "/unfiled"
    : `/workspaces/${workspaceId}?folder=none`;
}

/** Starts a new prompt in a library. */
export function newPromptPath(workspaceId: string | null): string {
  return workspaceId === null
    ? "/prompts/new"
    : `/prompts/new?workspace=${encodeURIComponent(workspaceId)}`;
}

/**
 * The workspace whose pages are open, from a path such as /workspaces/abc or
 * /workspaces/abc/trash, or null.
 */
export function workspaceIdFrom(pathname: string | null): string | null {
  const match = pathname?.match(/^\/workspaces\/([^/]+)/);
  return match?.[1] ? decodeURIComponent(match[1]) : null;
}

/** Whether a path is a library's list of prompts, which has a search. */
export function isLibraryPath(pathname: string): boolean {
  return pathname === "/" || /^\/workspaces\/[^/]+$/.test(pathname);
}
