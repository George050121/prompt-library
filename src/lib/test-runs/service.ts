import "server-only";

import { type ClaudeClient, streamClaude } from "@/lib/ai/claude";
import { meterFor } from "@/lib/ai/usage";
import { prisma } from "@/lib/db";
import { visibleTo } from "@/lib/library/scope";
import { recordPromptUse } from "@/lib/prompts/service";
import { fillTemplate } from "@/lib/prompts/variables";

import type { TestRunEvent, TestRunParams } from "./schemas";

// Test runs: a prompt sent to Claude as it is, with its variables filled in,
// and the answer streamed back as it's written. Anyone who can see a prompt
// can run it (see src/lib/library/scope.ts); the run counts toward their own
// daily limit.

/**
 * The most a test run may write, thinking included. Low effort keeps runs
 * quick; this is room for a long answer, not a target.
 */
export const TEST_RUN_MAX_TOKENS = 64_000;

/**
 * The text a test run sends: a prompt the user can see (not in the trash), or
 * one side of one of its optimizations, with the variables filled in. Null if
 * there's no such prompt or run.
 */
export async function testRunText(
  userId: string,
  promptId: string,
  { source, runId, values }: TestRunParams,
): Promise<string | null> {
  let template: string | undefined;
  if (source === "current") {
    const prompt = await prisma.prompt.findFirst({
      where: { id: promptId, deletedAt: null, ...visibleTo(userId) },
      select: { body: true },
    });
    template = prompt?.body;
  } else {
    const run = await prisma.optimizationRun.findFirst({
      where: {
        id: runId,
        promptId,
        prompt: { deletedAt: null, ...visibleTo(userId) },
      },
      select: { optimizedBody: true, inputVersion: { select: { body: true } } },
    });
    template =
      source === "optimized" ? run?.optimizedBody : run?.inputVersion.body;
  }
  return template === undefined ? null : fillTemplate(template, values);
}

/**
 * Runs the text and streams what happens, for the route to send on. A run
 * that got any answer, even one stopped partway, counts as using the prompt,
 * for the "most used" and "recently used" sorts.
 */
export async function* runTest(
  userId: string,
  promptId: string,
  text: string,
  signal?: AbortSignal,
  claude?: ClaudeClient,
): AsyncGenerator<TestRunEvent, void, undefined> {
  let answered = false;
  try {
    const events = streamClaude(
      {
        feature: "test-run",
        effort: "low",
        maxTokens: TEST_RUN_MAX_TOKENS,
        prompt: text,
        signal,
        meter: meterFor(userId),
      },
      claude,
    );
    for await (const event of events) {
      switch (event.type) {
        case "text":
          answered = true;
          yield event;
          break;
        case "done": {
          const { inputTokens, cacheWriteTokens, cacheReadTokens } =
            event.usage;
          yield {
            type: "done",
            usage: {
              inputTokens: inputTokens + cacheWriteTokens + cacheReadTokens,
              outputTokens: event.usage.outputTokens,
            },
            cutOff: event.cutOff,
          };
          break;
        }
        case "stopped":
          yield event;
          break;
        case "error":
          yield { type: "error", error: event.error, message: event.message };
      }
    }
  } finally {
    if (answered) {
      // The prompt may have gone to the trash meanwhile; the run still happened.
      await recordPromptUse(userId, promptId).catch(() => {});
    }
  }
}
