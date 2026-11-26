import "server-only";

import type {
  OptimizationRun,
  OptimizationStatus,
  Prisma,
} from "@/generated/prisma/client";
import type {
  ClaudeClient,
  ClaudeErrorKind,
  ClaudeReply,
  ClaudeUsage,
} from "@/lib/ai/claude";
import {
  optimizePrompt,
  type OptimizerResult,
  optimizerResultSchema,
  placeholderChanges,
} from "@/lib/ai/optimizer/optimize";
import { prisma } from "@/lib/db";
import { PromptNotFoundError } from "@/lib/prompts/service";

import { OPTIMIZE_MAX_LENGTH, tooLongToOptimize } from "./schemas";

// Optimizing a prompt: Claude rewrites its current version, and the result is
// saved as a pending run for the user to accept, edit or discard (PRO-32).

export type OptimizationDTO = {
  /** The run's ID. */
  id: string;
  promptId: string;
  /** The version that was optimized. */
  inputVersion: number;
  goal: string | null;
  optimizedPrompt: string;
  summary: string;
  changes: OptimizerResult["changes"];
  /** The model that answered. */
  model: string;
  usage: {
    /** Input tokens not read from the cache, cache writes included. */
    inputTokens: number;
    outputTokens: number;
    /** Input tokens read from the cache. */
    cachedTokens: number;
  };
  /**
   * Text in double braces, such as variables, that the original has and the
   * optimized prompt lost, even after a second try. The UI warns about it.
   */
  lostVariables: string[];
  /** Text in double braces the optimized prompt added, such as new variables. */
  addedVariables: string[];
  createdAt: Date;
};

/** A run with what the review screen shows alongside it. */
export type OptimizationReview = OptimizationDTO & {
  status: OptimizationStatus;
  /** The version that was optimized. */
  original: { title: string; body: string };
  /** The prompt as it is now, which may have moved past the original. */
  prompt: { title: string; currentVersion: number };
};

export type OptimizeOutcome =
  | { ok: true; data: OptimizationDTO }
  | { ok: false; error: ClaudeErrorKind; message: string };

/**
 * Optimizes the current version of the owner's prompt (not in the trash),
 * toward the goal if there is one, and saves the result as a pending run.
 * When the result loses a variable, Claude gets one more try that names what
 * was lost; if that loses some too, the result says which.
 *
 * Throws PromptNotFoundError for a prompt the owner doesn't have. Anything
 * Claude can't do (refused, rate limited, not set up…) comes back as a
 * failure with a message for the UI, and saves nothing.
 */
export async function optimizePromptVersion(
  ownerId: string,
  promptId: string,
  goal?: string,
  claude?: ClaudeClient,
): Promise<OptimizeOutcome> {
  const prompt = await prisma.prompt.findFirst({
    where: { id: promptId, ownerId, deletedAt: null },
    select: {
      description: true,
      versions: {
        orderBy: { version: "desc" },
        take: 1,
        select: { id: true, version: true, title: true, body: true },
      },
    },
  });
  const version = prompt?.versions[0];
  if (!prompt || !version) throw new PromptNotFoundError();

  if (version.body.length > OPTIMIZE_MAX_LENGTH) {
    return {
      ok: false,
      error: "too_long",
      message: tooLongToOptimize(version.body.length),
    };
  }

  const input = {
    body: version.body,
    title: version.title,
    description: prompt.description,
    goal,
  };
  const lost = (reply: ClaudeReply<OptimizerResult>) =>
    placeholderChanges(version.body, reply.output.optimizedPrompt).missing;

  const first = await optimizePrompt(input, claude);
  if (!first.ok) return first;
  let { reply } = first;
  let usage = reply.usage;
  const missing = lost(reply);

  if (missing.length > 0) {
    const second = await optimizePrompt({ ...input, keep: missing }, claude);
    // If the second try fails, the first answer still stands, with a warning.
    if (second.ok) {
      usage = addUsage(usage, second.reply.usage);
      if (lost(second.reply).length <= missing.length) reply = second.reply;
    }
  }

  const { optimizedPrompt, summary, changes } = reply.output;
  const run = await prisma.optimizationRun.create({
    data: {
      ownerId,
      promptId,
      inputVersionId: version.id,
      goal: goal ?? null,
      optimizedBody: optimizedPrompt,
      summary,
      changes,
      model: reply.model,
      inputTokens: usage.inputTokens + usage.cacheWriteTokens,
      outputTokens: usage.outputTokens,
      cachedTokens: usage.cacheReadTokens,
    },
  });

  return { ok: true, data: toDTO(run, version) };
}

/**
 * One of the owner's optimization runs for a prompt not in the trash, with
 * the version it started from and the prompt as it is now, or null.
 */
export async function getOptimization(
  ownerId: string,
  promptId: string,
  runId: string,
): Promise<OptimizationReview | null> {
  const run = await prisma.optimizationRun.findFirst({
    where: { id: runId, promptId, ownerId, prompt: { deletedAt: null } },
    include: {
      inputVersion: { select: { version: true, title: true, body: true } },
      prompt: {
        select: {
          title: true,
          versions: {
            orderBy: { version: "desc" },
            take: 1,
            select: { version: true },
          },
        },
      },
    },
  });
  if (!run) return null;
  const { inputVersion, prompt } = run;
  return {
    ...toDTO(run, inputVersion),
    status: run.status,
    original: { title: inputVersion.title, body: inputVersion.body },
    prompt: {
      title: prompt.title,
      currentVersion: prompt.versions[0]?.version ?? inputVersion.version,
    },
  };
}

function toDTO(
  run: OptimizationRun,
  inputVersion: { version: number; body: string },
): OptimizationDTO {
  const { missing, added } = placeholderChanges(
    inputVersion.body,
    run.optimizedBody,
  );
  return {
    id: run.id,
    promptId: run.promptId,
    inputVersion: inputVersion.version,
    goal: run.goal,
    optimizedPrompt: run.optimizedBody,
    summary: run.summary,
    changes: savedChanges(run.changes),
    model: run.model,
    usage: {
      inputTokens: run.inputTokens,
      outputTokens: run.outputTokens,
      cachedTokens: run.cachedTokens,
    },
    lostVariables: missing,
    addedVariables: added,
    createdAt: run.createdAt,
  };
}

/** The changes saved with a run. Anything unreadable shows as no changes. */
function savedChanges(json: Prisma.JsonValue): OptimizerResult["changes"] {
  const parsed = optimizerResultSchema.shape.changes.safeParse(json);
  return parsed.success ? parsed.data : [];
}

function addUsage(a: ClaudeUsage, b: ClaudeUsage): ClaudeUsage {
  return {
    inputTokens: a.inputTokens + b.inputTokens,
    outputTokens: a.outputTokens + b.outputTokens,
    cacheWriteTokens: a.cacheWriteTokens + b.cacheWriteTokens,
    cacheReadTokens: a.cacheReadTokens + b.cacheReadTokens,
  };
}
