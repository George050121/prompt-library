import "server-only";

import { requireUser } from "@/lib/session";

import * as discover from "./discover";
import type { DiscoverParams } from "./discover-params";

// Discover's reads, for Server Components. Discover is for signed-in users,
// so each one checks the session first, which means the calling component
// must sit inside <Suspense> under Cache Components.

/** What Discover lists for these params. See getDiscoverPage. */
export async function getMyDiscoverPage(params: DiscoverParams) {
  await requireUser();
  return discover.getDiscoverPage(params);
}

/** An item Discover shows, or null. See getCatalogItem. */
export async function getMyCatalogItem(id: string) {
  await requireUser();
  return discover.getCatalogItem(id);
}
