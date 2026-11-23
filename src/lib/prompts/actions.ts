"use server";

import { refresh } from "next/cache";
import { redirect, RedirectType } from "next/navigation";

import { requireUser } from "@/lib/session";

import {
  createPromptSchema,
  type FieldErrors,
  fieldErrorsFrom,
  updatePromptSchema,
} from "./schemas";
import * as service from "./service";
import type { PromptDTO } from "./service";

// Server actions for the signed-in user's prompts. Each one checks the session,
// validates its input, and returns a result a form can show instead of throwing.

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
  if (error instanceof service.PromptNotFoundError) {
    return { ok: false, error: "not_found" };
  }
  throw error;
}

export async function createPromptAction(
  input: unknown,
): Promise<ActionResult<PromptDTO>> {
  const { id: ownerId } = await requireUser();
  const parsed = createPromptSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: "invalid",
      fieldErrors: fieldErrorsFrom(parsed.error),
    };
  }
  try {
    const prompt = await service.createPrompt(ownerId, parsed.data);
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
  const { id: ownerId } = await requireUser();
  const parsed = updatePromptSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: "invalid",
      fieldErrors: fieldErrorsFrom(parsed.error),
    };
  }
  try {
    const prompt = await service.updatePrompt(ownerId, id, parsed.data);
    refresh();
    return { ok: true, data: prompt };
  } catch (error) {
    return failure(error);
  }
}

export async function deletePromptAction(
  id: string,
): Promise<ActionResult<null>> {
  const { id: ownerId } = await requireUser();
  try {
    await service.deletePrompt(ownerId, id);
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
  const { id: ownerId } = await requireUser();
  try {
    await service.recordPromptUse(ownerId, id);
    refresh();
    return { ok: true, data: null };
  } catch (error) {
    return failure(error);
  }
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
  const { id: ownerId } = await requireUser();
  if (!Number.isSafeInteger(version) || version < 1) {
    return { ok: false, error: "not_found" };
  }
  try {
    const result = await service.restoreVersion(ownerId, promptId, version);
    return { ok: true, data: result };
  } catch (error) {
    return failure(error);
  }
}

// The two actions below end by opening another page. On success they redirect
// instead of returning, so the destination arrives in the same response. On the
// client the call then rejects with Next.js's redirect signal: a catch block must
// pass it on with unstable_rethrow().

/** Copies a prompt and opens the copy. Returns only if it fails. */
export async function duplicatePromptAction(
  id: string,
): Promise<ActionFailure> {
  const { id: ownerId } = await requireUser();
  let copyId: string;
  try {
    copyId = (await service.duplicatePrompt(ownerId, id)).id;
  } catch (error) {
    return failure(error);
  }
  redirect(`/prompts/${copyId}`);
}

/**
 * Moves a prompt to the trash from its own page, then opens the library. It
 * replaces the history entry, so Back doesn't return to the deleted prompt.
 * Returns only if it fails.
 */
export async function deletePromptAndOpenLibraryAction(
  id: string,
): Promise<ActionFailure> {
  const { id: ownerId } = await requireUser();
  try {
    await service.deletePrompt(ownerId, id);
  } catch (error) {
    return failure(error);
  }
  redirect("/", RedirectType.replace);
}
