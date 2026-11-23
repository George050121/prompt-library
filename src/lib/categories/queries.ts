import "server-only";

import { requireUser } from "@/lib/session";

import * as service from "./service";

// Reads for the signed-in user, for Server Components. They read the session,
// so under Cache Components the calling component must sit inside <Suspense>.

/** The signed-in user's categories with prompt counts, for the sidebar. */
export async function listMyCategories() {
  const { id: ownerId } = await requireUser();
  return service.listCategories(ownerId);
}

/** The signed-in user's category, or null. */
export async function getMyCategory(id: string) {
  const { id: ownerId } = await requireUser();
  return service.getCategory(ownerId, id);
}
