import "server-only";

import { requireUser } from "@/lib/session";

import * as service from "./service";

// Reads for the signed-in user, for Server Components. They read the session,
// so under Cache Components the calling component must sit inside <Suspense>.

/** The signed-in user's folder tree for the sidebar, with prompt counts. */
export async function getMyFolderTree() {
  const { id: ownerId } = await requireUser();
  return service.getFolderTree(ownerId);
}
