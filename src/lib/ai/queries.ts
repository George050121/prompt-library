import "server-only";

import { requireUser } from "@/lib/session";

import { usageSummary } from "./usage";

// Reads for the signed-in user, for Server Components. They read the session,
// so under Cache Components the calling component must sit inside <Suspense>.

/** The signed-in user's AI usage this month and today. See usageSummary. */
export async function getMyUsageSummary() {
  const { id: userId } = await requireUser();
  return usageSummary(userId);
}
