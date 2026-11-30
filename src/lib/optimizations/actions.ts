"use server";

import { refresh } from "next/cache";

import type { ActionFailure } from "@/lib/prompts/actions";
import { fieldErrorsFrom } from "@/lib/prompts/schemas";
import { PromptNotFoundError } from "@/lib/prompts/service";
import { requireUser } from "@/lib/session";

import { optimizeInputSchema } from "./schemas";
import * as service from "./service";
import type { AcceptOutcome, DiscardOutcome, OptimizeOutcome } from "./service";

// Server actions for optimizing prompts. Each one checks the session,
// validates its input, and returns a result instead of throwing.

export type OptimizeActionResult = OptimizeOutcome | ActionFailure;

/**
 * Optimizes the current version of a prompt: `{ goal?, replaces? }`, where
 * `replaces` is the run this one tries again, discarded once this one is
 * saved. Returns the optimized prompt with its summary and changes, saved as
 * a pending run, or why it couldn't, with a message for the UI. This waits
 * for Claude, which can take a minute on a long prompt.
 */
export async function optimizePromptAction(
  promptId: string,
  input: unknown = {},
): Promise<OptimizeActionResult> {
  const { id: ownerId } = await requireUser();
  const parsed = optimizeInputSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: "invalid",
      fieldErrors: fieldErrorsFrom(parsed.error),
    };
  }
  try {
    return await service.optimizePromptVersion(ownerId, promptId, parsed.data);
  } catch (error) {
    if (error instanceof PromptNotFoundError) {
      return { ok: false, error: "not_found" };
    }
    throw error;
  }
}

/**
 * Accepts a pending optimization: its text becomes the prompt's new version.
 * Returns the version that's now current, or why it couldn't (already decided,
 * or not found).
 */
export async function acceptOptimizationAction(
  promptId: string,
  runId: string,
): Promise<AcceptOutcome> {
  const { id: ownerId } = await requireUser();
  const result = await service.acceptOptimization(ownerId, promptId, runId);
  if (result.ok) refresh();
  return result;
}

/** Discards a pending optimization, leaving the prompt as it is. */
export async function discardOptimizationAction(
  promptId: string,
  runId: string,
): Promise<DiscardOutcome> {
  const { id: ownerId } = await requireUser();
  const result = await service.discardOptimization(ownerId, promptId, runId);
  if (result.ok) refresh();
  return result;
}
