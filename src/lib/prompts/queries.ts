import "server-only";

import { cache } from "react";

import { requireUser } from "@/lib/session";

import { type ListPromptsInput, listPromptsSchema } from "./schemas";
import * as service from "./service";

// Reads for the signed-in user, for Server Components. They read the session,
// so under Cache Components the calling component must sit inside <Suspense>.
// Reads of a list take the workspace to look in, or look in the user's own
// library; they throw WorkspaceNotFoundError for a workspace the user isn't in.

/** A prompt the signed-in user can see, or null. */
export async function getMyPrompt(id: string) {
  const { id: userId } = await requireUser();
  return service.getPrompt(userId, id);
}

/**
 * A page of the signed-in user's prompts, in their own library or a
 * workspace's, or with `everywhere`, in every library they can see. Accepts
 * raw values (for example from URL search params) and validates them;
 * invalid values fall back to defaults.
 */
export async function listMyPrompts(
  input: ListPromptsInput = {},
  workspaceId: string | null = null,
  options: { everywhere?: boolean } = {},
) {
  const { id: userId } = await requireUser();
  const parsed = listPromptsSchema.safeParse(input);
  const params = parsed.success ? parsed.data : listPromptsSchema.parse({});
  return service.listPrompts(userId, params, workspaceId, options);
}

/**
 * The sort the signed-in user chose last for their prompt lists, or undefined.
 * Cached for the rest of the request.
 */
export const getMyLibrarySort = cache(async () => {
  const { id: userId } = await requireUser();
  return service.getLibrarySort(userId);
});

/**
 * The signed-in user's folders, categories and tags, for the prompt form, the
 * list's menus and the library's filters. Cached for the rest of the request.
 */
export const getMyPromptFormOptions = cache(
  async (workspaceId: string | null = null) => {
    const { id: userId } = await requireUser();
    return service.getPromptFormOptions(userId, workspaceId);
  },
);

/** The signed-in user's prompt with its folder trail, or null. */
export async function getMyPromptDetails(id: string) {
  const { id: userId } = await requireUser();
  return service.getPromptDetails(userId, id);
}

/** The signed-in user's prompt history, or null. See getPromptHistory. */
export async function getMyPromptHistory(
  id: string,
  query: { version?: number; compare?: number },
) {
  const { id: userId } = await requireUser();
  return service.getPromptHistory(userId, id, query);
}

/** The signed-in user's trash, or a workspace's, most recently deleted first. */
export async function listMyTrash(workspaceId: string | null = null) {
  const { id: userId } = await requireUser();
  return service.listTrash(userId, workspaceId);
}
