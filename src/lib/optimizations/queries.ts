import "server-only";

import { requireUser } from "@/lib/session";

import * as service from "./service";

// Reads for the signed-in user, for Server Components. They read the session,
// so under Cache Components the calling component must sit inside <Suspense>.

/**
 * One of the signed-in user's optimization runs for a prompt, with what the
 * review screen shows alongside it, or null. See getOptimization.
 */
export async function getMyOptimization(promptId: string, runId: string) {
  const { id: ownerId } = await requireUser();
  return service.getOptimization(ownerId, promptId, runId);
}

/**
 * The signed-in user's optimization runs for a prompt, newest first, or
 * null. See listOptimizations.
 */
export async function getMyOptimizationHistory(
  promptId: string,
  options: { limit?: number } = {},
) {
  const { id: ownerId } = await requireUser();
  return service.listOptimizations(ownerId, promptId, options);
}
