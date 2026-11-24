"use server";

import { refresh } from "next/cache";
import type { z } from "zod";

import type { ActionFailure, ActionResult } from "@/lib/prompts/actions";
import { fieldErrorsFrom } from "@/lib/prompts/schemas";
import { requireUser } from "@/lib/session";

import { mergeTagsSchema, renameTagSchema } from "./schemas";
import * as service from "./service";
import type { TagDTO } from "./service";

// Server actions for the tags page. Each one checks the session, validates its
// input, refreshes the page, and returns a result instead of throwing.

function invalid(error: z.ZodError): ActionFailure {
  return { ok: false, error: "invalid", fieldErrors: fieldErrorsFrom(error) };
}

function failure(error: unknown): ActionFailure {
  if (error instanceof service.TagRuleError) {
    return {
      ok: false,
      error: "invalid",
      fieldErrors: { [error.field]: [error.message] },
    };
  }
  if (error instanceof service.TagNotFoundError) {
    return { ok: false, error: "not_found" };
  }
  throw error;
}

/** Renames a tag: `{ name }`. */
export async function renameTagAction(
  id: string,
  input: unknown,
): Promise<ActionResult<TagDTO>> {
  const { id: ownerId } = await requireUser();
  const parsed = renameTagSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  try {
    const tag = await service.renameTag(ownerId, id, parsed.data.name);
    refresh();
    return { ok: true, data: tag };
  } catch (error) {
    return failure(error);
  }
}

/** Merges a tag into another: `{ targetId }`. */
export async function mergeTagsAction(
  id: string,
  input: unknown,
): Promise<ActionResult<{ prompts: number }>> {
  const { id: ownerId } = await requireUser();
  const parsed = mergeTagsSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  try {
    const result = await service.mergeTags(ownerId, id, parsed.data.targetId);
    refresh();
    return { ok: true, data: result };
  } catch (error) {
    return failure(error);
  }
}

/** Deletes a tag and takes it off every prompt. */
export async function deleteTagAction(
  id: string,
): Promise<ActionResult<{ prompts: number }>> {
  const { id: ownerId } = await requireUser();
  try {
    const result = await service.deleteTag(ownerId, id);
    refresh();
    return { ok: true, data: result };
  } catch (error) {
    return failure(error);
  }
}
