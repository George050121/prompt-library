import "server-only";

import { cache } from "react";

import { requireUser } from "@/lib/session";

import * as service from "./service";

// Reads for the signed-in user, for Server Components. They read the session,
// so under Cache Components the calling component must sit inside <Suspense>.

/** A folder the signed-in user can see, or null. */
export async function getMyFolder(id: string) {
  const { id: userId } = await requireUser();
  return service.getFolder(userId, id);
}

/**
 * The signed-in user's folder tree for the sidebar and the library's folder
 * filter, with prompt counts. Cached for the rest of the request.
 */
export const getMyFolderTree = cache(
  async (workspaceId: string | null = null) => {
    const { id: userId } = await requireUser();
    return service.getFolderTree(userId, workspaceId);
  },
);

/** The signed-in user's folder with its trail and subfolders, or null. */
export async function getMyFolderDetails(id: string) {
  const { id: userId } = await requireUser();
  return service.getFolderDetails(userId, id);
}

/** How many of the signed-in user's prompts aren't in any folder. */
export async function countMyUnfiledPrompts(workspaceId: string | null = null) {
  const { id: userId } = await requireUser();
  return service.countUnfiledPrompts(userId, workspaceId);
}
