import { z } from "zod";

// Input for optimizing a prompt. Shared by the server action and the Optimize
// dialog's goal picker.

/**
 * The longest prompt the optimizer takes, in characters (about 3,000 words).
 * Its answer repeats the whole prompt, improved, and has to fit in one reply
 * along with Claude's thinking, so this is well under the prompt limit.
 */
export const OPTIMIZE_MAX_LENGTH = 12_000;

/** Why a prompt this long can't be optimized. */
export function tooLongToOptimize(length: number): string {
  return `This prompt is ${length.toLocaleString("en")} characters long, and the optimizer takes up to ${OPTIMIZE_MAX_LENGTH.toLocaleString("en")}. Shorten it, or optimize it in parts.`;
}

/** The longest goal, in characters. */
export const OPTIMIZE_GOAL_MAX = 300;

/**
 * Goals to offer in the goal picker, as Claude reads them. Any other text
 * works too, as a custom goal.
 */
export const OPTIMIZE_GOALS = [
  "shorter",
  "more detailed",
  "more structured",
  "for code generation",
] as const;

export const optimizeInputSchema = z.object({
  // Blank means no goal: Claude improves the prompt as it judges best.
  goal: z
    .string()
    .trim()
    .max(
      OPTIMIZE_GOAL_MAX,
      `Keep the goal under ${OPTIMIZE_GOAL_MAX} characters.`,
    )
    .optional()
    .transform((goal) => goal || undefined),
});

export type OptimizeInput = z.input<typeof optimizeInputSchema>;
