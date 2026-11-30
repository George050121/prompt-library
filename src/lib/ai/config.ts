// The Claude API settings, read from the environment. Kept apart from the
// client (./claude.ts) so the server can check them as it starts up (see
// src/instrumentation.ts). It holds no secrets: in a browser bundle the key
// isn't there to read, since Next.js only exposes NEXT_PUBLIC_ variables.
//
// The key is optional for the app as a whole: without it everything works
// except the AI features, which say they aren't set up.

/** The model AI features use unless ANTHROPIC_MODEL names another. */
export const DEFAULT_CLAUDE_MODEL = "claude-opus-5-5";

/** How many AI requests each user may make a day unless AI_DAILY_LIMIT says. */
export const DEFAULT_AI_DAILY_LIMIT = 50;

export type ClaudeConfig = {
  apiKey: string;
  model: string;
};

/** Whether ANTHROPIC_API_KEY is set, so the AI features can call Claude. */
export function hasClaudeApiKey(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return Boolean(env.ANTHROPIC_API_KEY?.trim());
}

/** ANTHROPIC_API_KEY isn't set, so nothing can call Claude. */
export class MissingApiKeyError extends Error {
  constructor() {
    super(
      "ANTHROPIC_API_KEY is not set. The AI features need it to call Claude. " +
        "Add it to .env.local (see .env.example), or to the host's environment " +
        "variables, then restart the server.",
    );
    this.name = "MissingApiKeyError";
  }
}

/**
 * The Claude settings: the API key and the model (optional). Throws
 * MissingApiKeyError when there's no key, so a missing key shows up as one
 * clear error instead of a failed request.
 */
export function readClaudeConfig(
  env: Record<string, string | undefined> = process.env,
): ClaudeConfig {
  const apiKey = env.ANTHROPIC_API_KEY?.trim();
  if (!apiKey) throw new MissingApiKeyError();
  return {
    apiKey,
    model: env.ANTHROPIC_MODEL?.trim() || DEFAULT_CLAUDE_MODEL,
  };
}

/**
 * How many requests to Claude each user may make in any 24 hours: the whole
 * number in AI_DAILY_LIMIT, or 50. 0 turns the AI features off for everyone.
 * Anything else falls back to 50 (see dailyLimitProblem).
 */
export function readDailyLimit(
  env: Record<string, string | undefined> = process.env,
): number {
  const text = env.AI_DAILY_LIMIT?.trim();
  if (!text) return DEFAULT_AI_DAILY_LIMIT;
  return /^\d{1,9}$/.test(text) ? Number(text) : DEFAULT_AI_DAILY_LIMIT;
}

/** What's wrong with AI_DAILY_LIMIT, for a warning at startup, or null. */
export function dailyLimitProblem(
  env: Record<string, string | undefined> = process.env,
): string | null {
  const text = env.AI_DAILY_LIMIT?.trim();
  if (!text || /^\d{1,9}$/.test(text)) return null;
  return `AI_DAILY_LIMIT should be a whole number, such as 50, but it's "${text}". Using ${DEFAULT_AI_DAILY_LIMIT}.`;
}
