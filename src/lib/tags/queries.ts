import "server-only";

import { requireUser } from "@/lib/session";

import * as service from "./service";

// Reads for the signed-in user, for Server Components. They read the session,
// so under Cache Components the calling component must sit inside <Suspense>.

/** The signed-in user's tags by name, with prompt counts. */
export async function listMyTags() {
  const { id: ownerId } = await requireUser();
  return service.listTags(ownerId);
}

/** The signed-in user's tag, or null. */
export async function getMyTag(id: string) {
  const { id: ownerId } = await requireUser();
  return service.getTag(ownerId, id);
}
