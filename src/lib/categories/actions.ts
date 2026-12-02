"use server";

import { refresh } from "next/cache";
import type { z } from "zod";

import type { ActionFailure, ActionResult } from "@/lib/prompts/actions";
import { fieldErrorsFrom } from "@/lib/prompts/schemas";
import { requireUser } from "@/lib/session";
import { WorkspaceNotFoundError } from "@/lib/workspaces/service";

import { createCategorySchema, updateCategorySchema } from "./schemas";
import * as service from "./service";
import type { CategoryDTO } from "./service";

// Server actions for the categories the signed-in user can see: their own and
// their workspaces'. Like the folder actions, each one checks the session,
// validates its input, and returns a result the UI can show instead of
// throwing.

function invalid(error: z.ZodError): ActionFailure {
  return { ok: false, error: "invalid", fieldErrors: fieldErrorsFrom(error) };
}

function failure(error: unknown): ActionFailure {
  if (error instanceof service.CategoryNameTakenError) {
    return {
      ok: false,
      error: "invalid",
      fieldErrors: { [error.field]: [error.message] },
    };
  }
  if (
    error instanceof service.CategoryNotFoundError ||
    error instanceof WorkspaceNotFoundError
  ) {
    return { ok: false, error: "not_found" };
  }
  throw error;
}

/** Creates a category: `{ name, color?, workspaceId? }`. */
export async function createCategoryAction(
  input: unknown,
): Promise<ActionResult<CategoryDTO>> {
  const { id: userId } = await requireUser();
  const parsed = createCategorySchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  try {
    const category = await service.createCategory(userId, parsed.data);
    refresh();
    return { ok: true, data: category };
  } catch (error) {
    return failure(error);
  }
}

/** Renames or recolors a category: `{ name?, color? }`. */
export async function updateCategoryAction(
  id: string,
  input: unknown,
): Promise<ActionResult<CategoryDTO>> {
  const { id: userId } = await requireUser();
  const parsed = updateCategorySchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  try {
    const category = await service.updateCategory(userId, id, parsed.data);
    refresh();
    return { ok: true, data: category };
  } catch (error) {
    return failure(error);
  }
}

/**
 * Deletes a category; its prompts are left with none. It doesn't refresh the
 * page, because on the category's own page that would show "not found": the
 * caller moves on to another page if it needs to, then refreshes.
 */
export async function deleteCategoryAction(
  id: string,
): Promise<ActionResult<{ prompts: number }>> {
  const { id: userId } = await requireUser();
  try {
    return { ok: true, data: await service.deleteCategory(userId, id) };
  } catch (error) {
    return failure(error);
  }
}
