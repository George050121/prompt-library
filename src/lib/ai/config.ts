// The Claude API settings, read from the environment. Kept apart from the
// client (./claude.ts) so the server can check them as it starts up (see
// src/instrumentation.ts). It holds no secrets: in a browser bundle the key
// isn't there to read, since Next.js only exposes NEXT_PUBLIC_ variables.

/** The model AI features use unless ANTHROPIC_MODEL names another. */
export const DEFAULT_CLAUDE_MODEL = "claude-opus-5-5";

export type ClaudeConfig = {
  apiKey: string;
  model: string;
};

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
 * The Claude settings: the API key (required) and the model (optional).
 * Throws MissingApiKeyError when there's no key, so a missing key shows up as
 * one clear error instead of a failed request later.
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
