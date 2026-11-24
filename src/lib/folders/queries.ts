import "server-only";

import { cache } from "react";

import { requireUser } from "@/lib/session";

import * as service from "./service";

// Reads for the signed-in user, for Server Components. They read the session,
// so under Cache Components the calling component must sit inside <Suspense>.

/** The signed-in user's folder, or null if it doesn't exist or isn't theirs. */
export async function getMyFolder(id: string) {
  const { id: ownerId } = await requireUser();
  return service.getFolder(ownerId, id);
}

/**
 * The signed-in user's folder tree for the sidebar and the library's folder
 * filter, with prompt counts. Cached for the rest of the request.
 */
export const getMyFolderTree = cache(async () => {
  const { id: ownerId } = await requireUser();
  return service.getFolderTree(ownerId);
});

/** The signed-in user's folder with its trail and subfolders, or null. */
export async function getMyFolderDetails(id: string) {
  const { id: ownerId } = await requireUser();
  return service.getFolderDetails(ownerId, id);
}

/** How many of the signed-in user's prompts aren't in any folder. */
export async function countMyUnfiledPrompts() {
  const { id: ownerId } = await requireUser();
  return service.countUnfiledPrompts(ownerId);
}
