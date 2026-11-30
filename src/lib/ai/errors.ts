// What the UI says when an AI feature couldn't get an answer from Claude, and
// whether trying again could help. No server code, so client components can
// use it too; the server-only client (./claude.ts) re-exports it.

export const CLAUDE_ERROR_MESSAGES = {
  rate_limited:
    "Claude is getting too many requests right now. Wait a minute and try again.",
  unavailable: "Claude isn't available right now. Try again in a few minutes.",
  refused: "Claude declined this request. Try rewording the prompt.",
  too_long: "This prompt is too long for Claude. Shorten it and try again.",
  cut_off:
    "Claude's answer was too long and got cut off. Try again with a shorter prompt.",
  failed: "Something went wrong while asking Claude. Try again later.",
  not_set_up:
    "The AI features aren't set up yet: the server needs an Anthropic API key.",
  // The usual message says when more requests are available instead.
  limited:
    "You've reached the daily limit for AI requests. Try again tomorrow.",
} as const;

export type ClaudeErrorKind = keyof typeof CLAUDE_ERROR_MESSAGES;

/**
 * Whether the same request could work if you simply try again: Claude was
 * busy or briefly unavailable, or something went wrong on the way. Not for a
 * refusal, a prompt that's too long, the daily limit or a missing key, which
 * need something to change first.
 */
export function canRetry(kind: ClaudeErrorKind): boolean {
  return kind === "rate_limited" || kind === "unavailable" || kind === "failed";
}
