"use server";

import { refresh } from "next/cache";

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

function failure(error: unknown): ActionResult<never> {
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
