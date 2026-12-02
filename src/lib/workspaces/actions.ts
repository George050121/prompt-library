"use server";

import { refresh } from "next/cache";
import { z } from "zod";

import type { ActionFailure, ActionResult } from "@/lib/prompts/actions";
import { fieldErrorsFrom } from "@/lib/prompts/schemas";
import { requireUser } from "@/lib/session";

import { workspaceInputSchema, workspaceRoleSchema } from "./schemas";
import * as service from "./service";
import type { WorkspaceSummary } from "./service";

// Server actions for workspaces. Each one checks the session, validates its
// input, and returns a result the UI can show instead of throwing. Rules the
// workspace enforces, such as "only admins", come back as an "invalid" result
// with the message under `form`.

function invalid(error: z.ZodError): ActionFailure {
  return { ok: false, error: "invalid", fieldErrors: fieldErrorsFrom(error) };
}

function failure(error: unknown): ActionFailure {
  if (
    error instanceof service.WorkspaceRuleError ||
    error instanceof service.InviteUnusableError
  ) {
    return {
      ok: false,
      error: "invalid",
      fieldErrors: { form: [error.message] },
    };
  }
  if (error instanceof service.WorkspaceNotFoundError) {
    return { ok: false, error: "not_found" };
  }
  throw error;
}

const idSchema = z.string().min(1).max(100);

const isId = (value: unknown): value is string =>
  idSchema.safeParse(value).success;

const NOT_FOUND = { ok: false, error: "not_found" } as const;

/** Makes a workspace with the signed-in user as its admin: `{ name }`. */
export async function createWorkspaceAction(
  input: unknown,
): Promise<ActionResult<WorkspaceSummary>> {
  const { id: userId } = await requireUser();
  const parsed = workspaceInputSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const workspace = await service.createWorkspace(userId, parsed.data);
  refresh();
  return { ok: true, data: workspace };
}

/** Renames a workspace: `{ name }`. Admins only. */
export async function renameWorkspaceAction(
  id: unknown,
  input: unknown,
): Promise<ActionResult<{ id: string; name: string }>> {
  const { id: userId } = await requireUser();
  if (!isId(id)) return NOT_FOUND;
  const parsed = workspaceInputSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  try {
    const workspace = await service.renameWorkspace(userId, id, parsed.data);
    refresh();
    return { ok: true, data: workspace };
  } catch (error) {
    return failure(error);
  }
}

/**
 * Deletes a workspace for everyone. Admins only. It doesn't refresh the page,
 * which would show "not found": the caller moves on, then refreshes.
 */
export async function deleteWorkspaceAction(
  id: unknown,
): Promise<ActionResult<{ members: number }>> {
  const { id: userId } = await requireUser();
  if (!isId(id)) return NOT_FOUND;
  try {
    return { ok: true, data: await service.deleteWorkspace(userId, id) };
  } catch (error) {
    return failure(error);
  }
}

/**
 * Makes an invite link for 7 days. Admins only. Resolves to its token, which
 * can't be read back later; the browser turns it into a link.
 */
export async function createInviteAction(
  id: unknown,
): Promise<ActionResult<{ token: string; expiresAt: Date }>> {
  const { id: userId } = await requireUser();
  if (!isId(id)) return NOT_FOUND;
  try {
    const invite = await service.createInvite(userId, id);
    refresh();
    return { ok: true, data: invite };
  } catch (error) {
    return failure(error);
  }
}

/** Turns off every invite link that still works. Admins only. */
export async function revokeInvitesAction(
  id: unknown,
): Promise<ActionResult<{ revoked: number }>> {
  const { id: userId } = await requireUser();
  if (!isId(id)) return NOT_FOUND;
  try {
    const result = await service.revokeInvites(userId, id);
    refresh();
    return { ok: true, data: result };
  } catch (error) {
    return failure(error);
  }
}

/** Joins the workspace an invite link is for. */
export async function joinWorkspaceAction(
  token: unknown,
): Promise<ActionResult<{ workspaceId: string; joined: boolean }>> {
  const { id: userId } = await requireUser();
  if (typeof token !== "string") {
    return failure(new service.InviteUnusableError("invalid"));
  }
  try {
    const result = await service.acceptInvite(userId, token);
    refresh();
    return { ok: true, data: result };
  } catch (error) {
    return failure(error);
  }
}

/** Makes a member an admin, or an admin a member. Admins only. */
export async function setMemberRoleAction(
  id: unknown,
  memberId: unknown,
  role: unknown,
): Promise<ActionResult<null>> {
  const { id: userId } = await requireUser();
  if (!isId(id) || !isId(memberId)) return NOT_FOUND;
  const parsed = workspaceRoleSchema.safeParse(role);
  if (!parsed.success) return invalid(parsed.error);
  try {
    await service.setMemberRole(userId, id, memberId, parsed.data);
    refresh();
    return { ok: true, data: null };
  } catch (error) {
    return failure(error);
  }
}

/** Takes someone out of a workspace. Admins only. */
export async function removeMemberAction(
  id: unknown,
  memberId: unknown,
): Promise<ActionResult<null>> {
  const { id: userId } = await requireUser();
  if (!isId(id) || !isId(memberId)) return NOT_FOUND;
  try {
    await service.removeMember(userId, id, memberId);
    refresh();
    return { ok: true, data: null };
  } catch (error) {
    return failure(error);
  }
}

/**
 * Leaves a workspace. Like deleting, it doesn't refresh the page, which would
 * show "not found": the caller moves on, then refreshes.
 */
export async function leaveWorkspaceAction(
  id: unknown,
): Promise<ActionResult<null>> {
  const { id: userId } = await requireUser();
  if (!isId(id)) return NOT_FOUND;
  try {
    await service.leaveWorkspace(userId, id);
    return { ok: true, data: null };
  } catch (error) {
    return failure(error);
  }
}
