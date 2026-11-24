import "server-only";

import { cache } from "react";

import { requireUser } from "@/lib/session";

import { type ListPromptsInput, listPromptsSchema } from "./schemas";
import * as service from "./service";

// Reads for the signed-in user, for Server Components. They read the session,
// so under Cache Components the calling component must sit inside <Suspense>.

/** The signed-in user's prompt, or null if it doesn't exist or isn't theirs. */
export async function getMyPrompt(id: string) {
  const { id: ownerId } = await requireUser();
  return service.getPrompt(ownerId, id);
}

/**
 * A page of the signed-in user's prompts. Accepts raw values (for example from
 * URL search params) and validates them; invalid values fall back to defaults.
 */
export async function listMyPrompts(input: ListPromptsInput = {}) {
  const { id: ownerId } = await requireUser();
  const parsed = listPromptsSchema.safeParse(input);
  const params = parsed.success ? parsed.data : listPromptsSchema.parse({});
  return service.listPrompts(ownerId, params);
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
export const getMyPromptFormOptions = cache(async () => {
  const { id: ownerId } = await requireUser();
  return service.getPromptFormOptions(ownerId);
});

/** The signed-in user's prompt with its folder trail, or null. */
export async function getMyPromptDetails(id: string) {
  const { id: ownerId } = await requireUser();
  return service.getPromptDetails(ownerId, id);
}

/** The signed-in user's prompt history, or null. See getPromptHistory. */
export async function getMyPromptHistory(
  id: string,
  query: { version?: number; compare?: number },
) {
  const { id: ownerId } = await requireUser();
  return service.getPromptHistory(ownerId, id, query);
}

/** The signed-in user's trash, most recently deleted first. */
export async function listMyTrash() {
  const { id: ownerId } = await requireUser();
  return service.listTrash(ownerId);
}
