import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";

import {
  askClaudeFor,
  type ClaudeClient,
  type ClaudeMeter,
  type ClaudeResult,
} from "@/lib/ai/claude";

import {
  OPTIMIZER_PROMPT_VERSION,
  OPTIMIZER_SYSTEM_PROMPT,
} from "./system-prompt";

// Optimizing a prompt: Claude rewrites it following the optimizer's
// instructions (./system-prompt.ts) and answers in a fixed JSON shape.

/** What the optimizer returns. The field descriptions reach Claude too. */
export const optimizerResultSchema = z.object({
  optimizedPrompt: z
    .string()
    .describe("The complete improved prompt, ready to use as it is."),
  summary: z
    .string()
    .describe(
      "One or two sentences to the author about what changed and the main reason.",
    ),
  changes: z
    .array(
      z.object({
        description: z.string().describe("One specific change."),
        reason: z
          .string()
          .describe("Why it makes the prompt better, in a short sentence."),
      }),
    )
    .describe("Each meaningful change. Empty if nothing changed."),
});

export type OptimizerResult = z.infer<typeof optimizerResultSchema>;

const resultFormat = betaZodOutputFormat(optimizerResultSchema);

export type OptimizerInput = {
  /** The prompt's text. */
  body: string;
  /** What the author calls it, for context. */
  title?: string;
  description?: string | null;
  /** What the author wants from this rewrite, such as "shorter". */
  goal?: string;
  /**
   * Text in double braces to keep exactly, on a second try after the first
   * lost it.
   */
  keep?: string[];
};

/**
 * The request's user turn: the prompt in tags, so Claude reads it as text to
 * improve rather than as instructions, with its title, description and goal.
 */
export function optimizerMessage({
  body,
  title,
  description,
  goal,
  keep,
}: OptimizerInput): string {
  const parts = [
    ...(title ? [`<title>${title}</title>`] : []),
    ...(description ? [`<description>${description}</description>`] : []),
    `<prompt>\n${body}\n</prompt>`,
    ...(goal ? [`<goal>${goal}</goal>`] : []),
    ...(keep?.length
      ? [`Keep each of these exactly as written: ${keep.join(", ")}`]
      : []),
    goal ? "Improve this prompt toward the goal." : "Improve this prompt.",
  ];
  return parts.join("\n\n");
}

/**
 * Asks Claude to optimize a prompt. Thinks at medium effort: enough to judge
 * what a prompt needs without making the author wait long. Without an API key,
 * the result says the AI features aren't set up. With a meter, the call
 * counts against the user's daily limit and is recorded.
 */
export function optimizePrompt(
  input: OptimizerInput,
  claude?: ClaudeClient,
  meter?: ClaudeMeter,
): Promise<ClaudeResult<OptimizerResult>> {
  return askClaudeFor(
    {
      feature: `optimize@v${OPTIMIZER_PROMPT_VERSION}`,
      meter,
      effort: "medium",
      maxTokens: 16_000,
      system: OPTIMIZER_SYSTEM_PROMPT,
      // The same on every call, so repeat calls read it from the cache.
      cacheSystem: true,
      messages: [{ role: "user", content: optimizerMessage(input) }],
    },
    resultFormat,
    claude,
  );
}

// Anything in double braces on one line: variables, and other template syntax
// such as {{user.name}}, which the optimizer must keep as well.
const DOUBLE_BRACES = /\{\{[^{}\n]*\}\}/g;

const placeholders = (text: string) => new Set(text.match(DOUBLE_BRACES));

/**
 * How a rewrite changed the text in double braces, compared exactly as
 * written: what it lost (which breaks the prompt's variables) and what it
 * added (new variables, which the author should know about).
 */
export function placeholderChanges(
  original: string,
  optimized: string,
): { missing: string[]; added: string[] } {
  const before = placeholders(original);
  const after = placeholders(optimized);
  return {
    missing: [...before].filter((text) => !after.has(text)),
    added: [...after].filter((text) => !before.has(text)),
  };
}
