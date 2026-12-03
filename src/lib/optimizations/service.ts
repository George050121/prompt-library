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
import { meterFor } from "@/lib/ai/usage";
import {
  optimizePrompt,
  type OptimizerResult,
  optimizerResultSchema,
  placeholderChanges,
} from "@/lib/ai/optimizer/optimize";
import { prisma } from "@/lib/db";
import { visibleTo } from "@/lib/library/scope";
import { addVersion, PromptNotFoundError } from "@/lib/prompts/service";

import { OPTIMIZE_MAX_LENGTH, tooLongToOptimize, versionNote } from "./schemas";

// Optimizing a prompt: Claude rewrites its current version, and the result is
// saved as a pending run for the user to accept (as is or edited first) or
// discard. Anyone who can see a prompt can optimize it and see, accept or
// discard its runs (see src/lib/library/scope.ts); a run remembers who ran
// it, and counts toward their daily limit.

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
  prompt: { title: string; bodyLength: number; currentVersion: number };
  /** The version accepting it created, if it was accepted with changes. */
  resultVersion: number | null;
};

export type OptimizeOutcome =
  | { ok: true; data: OptimizationDTO }
  | { ok: false; error: ClaudeErrorKind; message: string };

/** A run in a prompt's optimization history. */
export type OptimizationSummary = {
  id: string;
  goal: string | null;
  summary: string;
  status: OptimizationStatus;
  /** The model that answered. */
  model: string;
  /** The version that was optimized. */
  inputVersion: number;
  /** The version accepting it created, if it was accepted with changes. */
  resultVersion: number | null;
  createdAt: Date;
};

export type OptimizationHistory = {
  prompt: { title: string };
  /** Newest first. */
  runs: OptimizationSummary[];
  /** How many runs the prompt has in all. */
  total: number;
};

/** Why a run couldn't be accepted or discarded. */
export type DecisionFailure =
  | { ok: false; error: "not_found" }
  | {
      ok: false;
      error: "decided";
      status: Exclude<OptimizationStatus, "PENDING">;
    };

export type AcceptOutcome =
  | {
      ok: true;
      /** The version that's now current, and whether accepting created it. */
      data: { version: number; changed: boolean };
    }
  | DecisionFailure;

export type DiscardOutcome = { ok: true } | DecisionFailure;

/**
 * Optimizes the current version of a prompt the user can see (not in the trash),
 * toward the goal if there is one, and saves the result as a pending run.
 * When the result loses a variable, Claude gets one more try that names what
 * was lost; if that loses some too, the result says which. Trying again
 * passes the run this one `replaces`, which is discarded once this one is
 * saved, if it's still pending.
 *
 * Throws PromptNotFoundError for a prompt the user can't see. Anything
 * Claude can't do (refused, rate limited, not set up…) comes back as a
 * failure with a message for the UI, and saves nothing. The calls count
 * toward the user's own daily limit, whoever's prompt it is.
 */
export async function optimizePromptVersion(
  userId: string,
  promptId: string,
  { goal, replaces }: { goal?: string; replaces?: string } = {},
  claude?: ClaudeClient,
): Promise<OptimizeOutcome> {
  const prompt = await prisma.prompt.findFirst({
    where: { id: promptId, deletedAt: null, ...visibleTo(userId) },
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

  const meter = meterFor(userId);
  const first = await optimizePrompt(input, claude, meter);
  if (!first.ok) return first;
  let { reply } = first;
  let usage = reply.usage;
  const missing = lost(reply);

  if (missing.length > 0) {
    const second = await optimizePrompt(
      { ...input, keep: missing },
      claude,
      meter,
    );
    // If the second try fails, the first answer still stands, with a warning.
    if (second.ok) {
      usage = addUsage(usage, second.reply.usage);
      if (lost(second.reply).length <= missing.length) reply = second.reply;
    }
  }

  const { optimizedPrompt, summary, changes } = reply.output;
  const run = await prisma.optimizationRun.create({
    data: {
      ownerId: userId,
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
  if (replaces) {
    await prisma.optimizationRun.updateMany({
      where: { id: replaces, promptId, status: "PENDING" },
      data: { status: "DISCARDED" },
    });
  }

  return { ok: true, data: toDTO(run, version) };
}

/**
 * Accepts a pending run of a prompt the user can see: its optimized text becomes the
 * prompt's text, saved as a new version marked as optimized, with Claude's
 * summary as the note. The title stays. Restoring the previous version undoes
 * it. If the prompt already has that text, no version is saved, but the run
 * still counts as accepted.
 */
export async function acceptOptimization(
  userId: string,
  promptId: string,
  runId: string,
): Promise<AcceptOutcome> {
  return prisma.$transaction(async (tx) => {
    const failed = await decide(tx, userId, promptId, runId, "ACCEPTED");
    if (failed) return failed;
    const run = await tx.optimizationRun.findUniqueOrThrow({
      where: { id: runId },
      select: {
        optimizedBody: true,
        summary: true,
        prompt: { select: { title: true, body: true } },
      },
    });

    if (run.optimizedBody === run.prompt.body) {
      const latest = await tx.promptVersion.findFirstOrThrow({
        where: { promptId },
        orderBy: { version: "desc" },
        select: { version: true },
      });
      return { ok: true, data: { version: latest.version, changed: false } };
    }

    const version = await addVersion(tx, promptId, {
      title: run.prompt.title,
      body: run.optimizedBody,
      source: "OPTIMIZED",
      note: versionNote(run.summary),
      authorId: userId,
    });
    await tx.prompt.update({
      where: { id: promptId },
      data: { body: run.optimizedBody },
    });
    await tx.optimizationRun.update({
      where: { id: runId },
      data: { resultVersionId: version.id },
    });
    return { ok: true, data: { version: version.version, changed: true } };
  });
}

/**
 * Discards a pending run of a prompt the user can see. The prompt doesn't
 * change, and the run stays in its history, marked discarded.
 */
export async function discardOptimization(
  userId: string,
  promptId: string,
  runId: string,
): Promise<DiscardOutcome> {
  return prisma.$transaction(
    async (tx) =>
      (await decide(tx, userId, promptId, runId, "DISCARDED")) ?? {
        ok: true,
      },
  );
}

/**
 * Marks a pending run of a prompt the user can see, not in the trash, as
 * decided. Returns why it couldn't, or null if it did. Two decisions at once
 * can't both win: the second finds the run no longer pending.
 */
async function decide(
  tx: Prisma.TransactionClient,
  userId: string,
  promptId: string,
  runId: string,
  status: Exclude<OptimizationStatus, "PENDING">,
): Promise<DecisionFailure | null> {
  const where = {
    id: runId,
    promptId,
    prompt: { deletedAt: null, ...visibleTo(userId) },
  };
  const { count } = await tx.optimizationRun.updateMany({
    where: { ...where, status: "PENDING" },
    data: { status },
  });
  if (count === 1) return null;
  const run = await tx.optimizationRun.findFirst({
    where,
    select: { status: true },
  });
  return run && run.status !== "PENDING"
    ? { ok: false, error: "decided", status: run.status }
    : { ok: false, error: "not_found" };
}

/**
 * An optimization run of a prompt the user can see, not in the trash, with
 * the version it started from and the prompt as it is now, or null.
 */
export async function getOptimization(
  userId: string,
  promptId: string,
  runId: string,
): Promise<OptimizationReview | null> {
  const run = await prisma.optimizationRun.findFirst({
    where: {
      id: runId,
      promptId,
      prompt: { deletedAt: null, ...visibleTo(userId) },
    },
    include: {
      inputVersion: { select: { version: true, title: true, body: true } },
      resultVersion: { select: { version: true } },
      prompt: {
        select: {
          title: true,
          body: true,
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
      bodyLength: prompt.body.length,
      currentVersion: prompt.versions[0]?.version ?? inputVersion.version,
    },
    resultVersion: run.resultVersion?.version ?? null,
  };
}

/**
 * The optimization runs of a prompt the user can see (not in the trash),
 * whoever ran them, newest first: all of them, or the latest `limit`. Null
 * if there's no such prompt.
 */
export async function listOptimizations(
  userId: string,
  promptId: string,
  { limit }: { limit?: number } = {},
): Promise<OptimizationHistory | null> {
  const prompt = await prisma.prompt.findFirst({
    where: { id: promptId, deletedAt: null, ...visibleTo(userId) },
    select: { title: true },
  });
  if (!prompt) return null;
  const where = { promptId };
  const [rows, total] = await prisma.$transaction([
    prisma.optimizationRun.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: limit,
      select: {
        id: true,
        goal: true,
        summary: true,
        status: true,
        model: true,
        createdAt: true,
        inputVersion: { select: { version: true } },
        resultVersion: { select: { version: true } },
      },
    }),
    prisma.optimizationRun.count({ where }),
  ]);
  return {
    prompt,
    runs: rows.map(({ inputVersion, resultVersion, ...run }) => ({
      ...run,
      inputVersion: inputVersion.version,
      resultVersion: resultVersion?.version ?? null,
    })),
    total,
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
