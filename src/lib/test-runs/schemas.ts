import { z } from "zod";

import type { ClaudeErrorKind } from "@/lib/ai/errors";
import { VARIABLE_NAME_MAX } from "@/lib/prompts/variables";

// What a test run sends and gets back. Shared by the route and the Test run
// panel.

/**
 * Which text to run: the prompt's current version, or for an optimization,
 * the version it started from ("original") or Claude's suggestion
 * ("optimized").
 */
export const TEST_RUN_SOURCES = ["current", "original", "optimized"] as const;
export type TestRunSource = (typeof TEST_RUN_SOURCES)[number];

/** The longest value for one variable, in characters. */
export const TEST_RUN_VALUE_MAX = 20_000;

const TEST_RUN_VARIABLES_MAX = 100;

/**
 * The longest text a test run sends, in characters, once the values are
 * filled in. A prompt can be 50,000 characters, so this leaves room for the
 * values. Without it, 100 long values could send about 2 million characters,
 * some $2 of input on every run. This is about 25,000 tokens, or 10 cents.
 */
export const TEST_RUN_TEXT_MAX = 100_000;

export const testRunInputSchema = z
  .object({
    source: z.enum(TEST_RUN_SOURCES).default("current"),
    /** The optimization run, for "original" and "optimized". */
    runId: z.string().trim().min(1).optional(),
    /** Values for the prompt's {{variables}}, by name. */
    values: z
      .record(
        z.string().max(VARIABLE_NAME_MAX),
        z.string().max(TEST_RUN_VALUE_MAX),
      )
      .default({})
      .refine(
        (values) => Object.keys(values).length <= TEST_RUN_VARIABLES_MAX,
        `Fill in at most ${TEST_RUN_VARIABLES_MAX} variables.`,
      ),
  })
  .refine((input) => input.source === "current" || input.runId, {
    message: "Say which optimization to run.",
    path: ["runId"],
  });

export type TestRunInput = z.input<typeof testRunInputSchema>;
export type TestRunParams = z.output<typeof testRunInputSchema>;

/** What the test-run route streams back, one JSON object per line. */
export type TestRunEvent =
  | { type: "text"; text: string }
  | {
      type: "done";
      usage: { inputTokens: number; outputTokens: number };
      /** The answer hit the length limit and stopped partway. */
      cutOff: boolean;
    }
  | { type: "stopped" }
  | { type: "error"; error: ClaudeErrorKind; message: string };
