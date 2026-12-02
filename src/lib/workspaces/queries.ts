import "server-only";

import { requireUser } from "@/lib/session";

import * as service from "./service";

// Reads for the signed-in user, for Server Components. They read the session,
// so under Cache Components the calling component must sit inside <Suspense>.

/** The signed-in user's workspaces, for the sidebar. */
export async function listMyWorkspaces() {
  const { id: userId } = await requireUser();
  return service.listWorkspaces(userId);
}

/**
 * A workspace the signed-in user is in, with its members, or null. The
 * user's own ID comes with it, to mark them in the member list.
 */
export async function getMyWorkspace(id: string) {
  const { id: userId } = await requireUser();
  const workspace = await service.getWorkspace(userId, id);
  return workspace ? { workspace, userId } : null;
}

/** Where an invite link leads, for the signed-in user. */
export async function lookupMyInvite(token: string) {
  const { id: userId } = await requireUser();
  return service.lookupInvite(userId, token);
}
