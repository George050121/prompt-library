"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";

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

/**
 * Moves a prompt to the trash. It doesn't refresh the page, because on the
 * prompt's own page that would show "not found": the caller moves on to
 * another page instead.
 */
export async function deletePromptAction(
  id: string,
): Promise<ActionResult<null>> {
  const { id: ownerId } = await requireUser();
  try {
    await service.deletePrompt(ownerId, id);
    return { ok: true, data: null };
  } catch (error) {
    return failure(error);
  }
}

/** Takes a prompt out of the trash, for Undo and the trash page. */
export async function restorePromptAction(
  id: string,
): Promise<ActionResult<null>> {
  const { id: ownerId } = await requireUser();
  try {
    await service.restorePrompt(ownerId, id);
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
  const { id: ownerId } = await requireUser();
  try {
    await service.deletePromptForever(ownerId, id);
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

// The action below ends by opening another page. On success it redirects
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
