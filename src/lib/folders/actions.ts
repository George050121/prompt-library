"use server";

import { refresh } from "next/cache";
import type { z } from "zod";

import type { ActionFailure, ActionResult } from "@/lib/prompts/actions";
import { fieldErrorsFrom } from "@/lib/prompts/schemas";
import { requireUser } from "@/lib/session";
import { WorkspaceNotFoundError } from "@/lib/workspaces/service";

import {
  createFolderSchema,
  deleteFolderSchema,
  moveFolderSchema,
  moveFolderToLibrarySchema,
  renameFolderSchema,
} from "./schemas";
import * as service from "./service";
import type { DeleteFolderResult, FolderDTO } from "./service";

// Server actions for the folders the signed-in user can see: their own and
// their workspaces'. Like the prompt actions, each one checks the session,
// validates its input, and returns a result the UI can show instead of
// throwing. Every change but delete refreshes the page, so the sidebar's
// folder tree is up to date.

function invalid(error: z.ZodError): ActionFailure {
  return { ok: false, error: "invalid", fieldErrors: fieldErrorsFrom(error) };
}

function failure(error: unknown): ActionFailure {
  if (error instanceof service.FolderRuleError) {
    return {
      ok: false,
      error: "invalid",
      fieldErrors: { [error.field]: [error.message] },
    };
  }
  if (
    error instanceof service.FolderNotFoundError ||
    error instanceof WorkspaceNotFoundError
  ) {
    return { ok: false, error: "not_found" };
  }
  throw error;
}

/** Creates a folder: `{ name, parentId?, workspaceId? }`. */
export async function createFolderAction(
  input: unknown,
): Promise<ActionResult<FolderDTO>> {
  const { id: userId } = await requireUser();
  const parsed = createFolderSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  try {
    const folder = await service.createFolder(userId, parsed.data);
    refresh();
    return { ok: true, data: folder };
  } catch (error) {
    return failure(error);
  }
}

/** Renames a folder: `{ name }`. */
export async function renameFolderAction(
  id: string,
  input: unknown,
): Promise<ActionResult<FolderDTO>> {
  const { id: userId } = await requireUser();
  const parsed = renameFolderSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  try {
    const folder = await service.renameFolder(userId, id, parsed.data.name);
    refresh();
    return { ok: true, data: folder };
  } catch (error) {
    return failure(error);
  }
}

/** Moves or reorders a folder: `{ parentId, position? }`. */
export async function moveFolderAction(
  id: string,
  input: unknown,
): Promise<ActionResult<FolderDTO>> {
  const { id: userId } = await requireUser();
  const parsed = moveFolderSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  try {
    const folder = await service.moveFolder(userId, id, parsed.data);
    refresh();
    return { ok: true, data: folder };
  } catch (error) {
    return failure(error);
  }
}

/**
 * Moves a folder, with everything in it, to another library: `{ workspaceId,
 * parentId }`. Into a workspace shares it with its members; `workspaceId`
 * null brings it back to the user's own library. See moveFolderToLibrary.
 */
export async function moveFolderToLibraryAction(
  id: string,
  input: unknown,
): Promise<ActionResult<FolderDTO>> {
  const { id: userId } = await requireUser();
  const parsed = moveFolderToLibrarySchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  try {
    const folder = await service.moveFolderToLibrary(userId, id, parsed.data);
    refresh();
    return { ok: true, data: folder };
  } catch (error) {
    return failure(error);
  }
}

/**
 * Deletes a folder: `{ contents: "move" | "trash" }`, "move" by default. See
 * deleteFolder for what each option does. It doesn't refresh the page, because
 * on the deleted folder's own page that would show "not found": the caller
 * moves on to another page if it needs to, then refreshes.
 */
export async function deleteFolderAction(
  id: string,
  input: unknown = {},
): Promise<ActionResult<DeleteFolderResult>> {
  const { id: userId } = await requireUser();
  const parsed = deleteFolderSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  try {
    const result = await service.deleteFolder(userId, id, parsed.data.contents);
    return { ok: true, data: result };
  } catch (error) {
    return failure(error);
  }
}
