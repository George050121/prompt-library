"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import type { z } from "zod";

import { copyToOwnLibrary } from "@/lib/import-export/service";
import { requireUser } from "@/lib/session";
import { WorkspaceNotFoundError } from "@/lib/workspaces/service";

import {
  addTagToPromptsSchema,
  createPromptSchema,
  type FieldErrors,
  fieldErrorsFrom,
  isPromptSort,
  movePromptsSchema,
  movePromptsToLibrarySchema,
  promptIdsSchema,
  setPromptsCategorySchema,
  updatePromptSchema,
} from "./schemas";
import * as service from "./service";
import type { AddTagResult, PromptDTO } from "./service";

// Server actions for the prompts the signed-in user can see: their own and
// their workspaces'. Each one checks the session, validates its input, and
// returns a result a form can show instead of throwing. The services check
// access; a workspace the user isn't in is "not_found", like a prompt.

export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: "invalid"; fieldErrors: FieldErrors }
  | { ok: false; error: "not_found" };

export type ActionFailure = Exclude<ActionResult<never>, { ok: true }>;

function failure(error: unknown): ActionFailure {
  if (error instanceof service.InvalidReferenceError) {
    return {
      ok: false,
      error: "invalid",
      fieldErrors: { [error.field]: [error.message] },
    };
  }
  if (
    error instanceof service.PromptNotFoundError ||
    error instanceof WorkspaceNotFoundError
  ) {
    return { ok: false, error: "not_found" };
  }
  throw error;
}

export async function createPromptAction(
  input: unknown,
): Promise<ActionResult<PromptDTO>> {
  const { id: userId } = await requireUser();
  const parsed = createPromptSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: "invalid",
      fieldErrors: fieldErrorsFrom(parsed.error),
    };
  }
  try {
    const prompt = await service.createPrompt(userId, parsed.data);
    refresh();
    return { ok: true, data: prompt };
  } catch (error) {
    return failure(error);
  }
}

export async function updatePromptAction(
  id: string,
  input: unknown,
): Promise<ActionResult<PromptDTO>> {
  const { id: userId } = await requireUser();
  const parsed = updatePromptSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: "invalid",
      fieldErrors: fieldErrorsFrom(parsed.error),
    };
  }
  try {
    const prompt = await service.updatePrompt(userId, id, parsed.data);
    refresh();
    return { ok: true, data: prompt };
  } catch (error) {
    return failure(error);
  }
}

/**
 * Moves a prompt to the trash. It doesn't refresh the page, because on the
 * prompt's own page that would show "not found": the caller moves on to
 * another page instead.
 */
export async function deletePromptAction(
  id: string,
): Promise<ActionResult<null>> {
  const { id: userId } = await requireUser();
  try {
    await service.deletePrompt(userId, id);
    return { ok: true, data: null };
  } catch (error) {
    return failure(error);
  }
}

/** Takes a prompt out of the trash, for Undo and the trash page. */
export async function restorePromptAction(
  id: string,
): Promise<ActionResult<null>> {
  const { id: userId } = await requireUser();
  try {
    await service.restorePrompt(userId, id);
    refresh();
    return { ok: true, data: null };
  } catch (error) {
    return failure(error);
  }
}

/** Deletes a prompt in the trash for good. */
export async function deletePromptForeverAction(
  id: string,
): Promise<ActionResult<null>> {
  const { id: userId } = await requireUser();
  try {
    await service.deletePromptForever(userId, id);
    refresh();
    return { ok: true, data: null };
  } catch (error) {
    return failure(error);
  }
}

/**
 * Counts a copy of the prompt. The browser copies the text first and then
 * calls this, so a failure here doesn't undo the copy.
 */
export async function recordPromptCopyAction(
  id: string,
): Promise<ActionResult<null>> {
  const { id: userId } = await requireUser();
  try {
    await service.recordPromptUse(userId, id);
    refresh();
    return { ok: true, data: null };
  } catch (error) {
    return failure(error);
  }
}

/** Stars a prompt, or unstars it with false. */
export async function setPromptFavoriteAction(
  id: string,
  isFavorite: boolean,
): Promise<ActionResult<null>> {
  const { id: userId } = await requireUser();
  if (typeof isFavorite !== "boolean") {
    return {
      ok: false,
      error: "invalid",
      fieldErrors: { isFavorite: ["Choose whether it's a favorite."] },
    };
  }
  try {
    await service.setPromptFavorite(userId, id, isFavorite);
    refresh();
    return { ok: true, data: null };
  } catch (error) {
    return failure(error);
  }
}

/**
 * Remembers how the user sorted a list of prompts, so lists opened without a
 * sort in the URL use it. The list itself goes by its URL, so nothing needs
 * to refresh.
 */
export async function setLibrarySortAction(
  sort: string,
): Promise<ActionResult<null>> {
  const { id: userId } = await requireUser();
  if (!isPromptSort(sort)) {
    return {
      ok: false,
      error: "invalid",
      fieldErrors: { sort: ["Choose one of the sorts."] },
    };
  }
  await service.setLibrarySort(userId, sort);
  return { ok: true, data: null };
}

/**
 * Makes an old version the current one, saved as a new version. Returns the
 * number of the version that's now current, for the history page to open, and
 * whether anything was saved (not if the prompt already matched).
 */
export async function restoreVersionAction(
  promptId: string,
  version: number,
): Promise<ActionResult<{ version: number; restored: boolean }>> {
  const { id: userId } = await requireUser();
  if (!Number.isSafeInteger(version) || version < 1) {
    return { ok: false, error: "not_found" };
  }
  try {
    const result = await service.restoreVersion(userId, promptId, version);
    return { ok: true, data: result };
  } catch (error) {
    return failure(error);
  }
}

// Changes to several prompts at once, for the list's selection and "Move to…".
// Each refreshes the page and returns how many prompts changed. If none of the
// prompts can be changed any more (deleted, say), the result is "not_found".

function invalid(error: z.ZodError): ActionFailure {
  return { ok: false, error: "invalid", fieldErrors: fieldErrorsFrom(error) };
}

/** Runs a bulk change, refreshes, and turns a count of 0 into "not_found". */
async function bulk<T>(
  change: () => Promise<T>,
  changed: (result: T) => number,
): Promise<ActionResult<T>> {
  try {
    const result = await change();
    refresh();
    if (changed(result) === 0) return { ok: false, error: "not_found" };
    return { ok: true, data: result };
  } catch (error) {
    return failure(error);
  }
}

const count = (n: number) => n;

/** Moves prompts into a folder: `{ ids, folderId }`, null for no folder. */
export async function movePromptsAction(
  input: unknown,
): Promise<ActionResult<number>> {
  const { id: userId } = await requireUser();
  const parsed = movePromptsSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const { ids, folderId } = parsed.data;
  return bulk(() => service.movePrompts(userId, ids, folderId), count);
}

/**
 * Moves prompts to another library: `{ ids, workspaceId, folderId }`. Into a
 * workspace shares them with its members; `workspaceId` null brings them
 * back to the user's own library. `folderId` is a folder there, or null.
 */
export async function movePromptsToLibraryAction(
  input: unknown,
): Promise<ActionResult<number>> {
  const { id: userId } = await requireUser();
  const parsed = movePromptsToLibrarySchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const { ids, ...target } = parsed.data;
  return bulk(() => service.movePromptsToLibrary(userId, ids, target), count);
}

/** Sets the prompts' category: `{ ids, categoryId }`, null for none. */
export async function setPromptsCategoryAction(
  input: unknown,
): Promise<ActionResult<number>> {
  const { id: userId } = await requireUser();
  const parsed = setPromptsCategorySchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const { ids, categoryId } = parsed.data;
  return bulk(() => service.setPromptsCategory(userId, ids, categoryId), count);
}

/** Adds a tag to the prompts: `{ ids, tagId }`. */
export async function addTagToPromptsAction(
  input: unknown,
): Promise<ActionResult<AddTagResult>> {
  const { id: userId } = await requireUser();
  const parsed = addTagToPromptsSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const { ids, tagId } = parsed.data;
  return bulk(
    () => service.addTagToPrompts(userId, ids, tagId),
    (result) => result.added + result.alreadyTagged + result.full,
  );
}

/** Moves the prompts to the trash: `{ ids }`. */
export async function deletePromptsAction(
  input: unknown,
): Promise<ActionResult<number>> {
  const { id: userId } = await requireUser();
  const parsed = promptIdsSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  return bulk(() => service.deletePrompts(userId, parsed.data.ids), count);
}

/** Takes the prompts back out of the trash, for Undo: `{ ids }`. */
export async function restorePromptsAction(
  input: unknown,
): Promise<ActionResult<number>> {
  const { id: userId } = await requireUser();
  const parsed = promptIdsSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  return bulk(() => service.restorePrompts(userId, parsed.data.ids), count);
}

/**
 * Copies a workspace's prompt into the user's own library, unfiled. Returns
 * the copy's ID, for opening it.
 */
export async function copyToMyLibraryAction(
  id: string,
): Promise<ActionResult<{ id: string }>> {
  const { id: userId } = await requireUser();
  let copyId: string;
  try {
    copyId = await copyToOwnLibrary(userId, id);
  } catch (error) {
    return failure(error);
  }
  // The sidebar lists the category and tags the copy may have added.
  refresh();
  return { ok: true, data: { id: copyId } };
}

// The action below ends by opening another page. On success it redirects
// instead of returning, so the destination arrives in the same response. On the
// client the call then rejects with Next.js's redirect signal: a catch block must
// pass it on with unstable_rethrow().

/** Copies a prompt and opens the copy. Returns only if it fails. */
export async function duplicatePromptAction(
  id: string,
): Promise<ActionFailure> {
  const { id: userId } = await requireUser();
  let copyId: string;
  try {
    copyId = (await service.duplicatePrompt(userId, id)).id;
  } catch (error) {
    return failure(error);
  }
  redirect(`/prompts/${copyId}`);
}
