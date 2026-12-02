import "server-only";

import { cache } from "react";

import { requireUser } from "@/lib/session";

import * as service from "./service";

// Reads for the signed-in user, for Server Components. They read the session,
// so under Cache Components the calling component must sit inside <Suspense>.

/**
 * Every library the signed-in user can move prompts and folders to, for
 * Move to… and drag and drop. Cached for the rest of the request.
 */
export const getMyLibraries = cache(async () => {
  const { id: userId } = await requireUser();
  return service.listLibraries(userId);
});
