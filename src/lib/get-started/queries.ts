import "server-only";

import { requireUser } from "@/lib/session";

import * as service from "./service";

/**
 * What the Get started guide shows the signed-in user. Reads the session, so
 * under Cache Components the calling component must sit inside <Suspense>.
 */
export async function getMyGetStartedState() {
  const { id: userId } = await requireUser();
  return service.getGetStartedState(userId);
}
