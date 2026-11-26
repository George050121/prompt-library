"use server";

import type { ActionFailure } from "@/lib/prompts/actions";
import { fieldErrorsFrom } from "@/lib/prompts/schemas";
import { PromptNotFoundError } from "@/lib/prompts/service";
import { requireUser } from "@/lib/session";

import { optimizeInputSchema } from "./schemas";
import * as service from "./service";
import type { OptimizeOutcome } from "./service";

// Server actions for optimizing prompts. Each one checks the session,
// validates its input, and returns a result instead of throwing.

export type OptimizeActionResult = OptimizeOutcome | ActionFailure;

/**
 * Optimizes the current version of a prompt: `{ goal? }`. Returns the
 * optimized prompt with its summary and changes, saved as a pending run, or
 * why it couldn't, with a message for the UI. This waits for Claude, which
 * can take a minute on a long prompt.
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
    return await service.optimizePromptVersion(
      ownerId,
      promptId,
      parsed.data.goal,
    );
  } catch (error) {
    if (error instanceof PromptNotFoundError) {
      return { ok: false, error: "not_found" };
    }
    throw error;
  }
}
