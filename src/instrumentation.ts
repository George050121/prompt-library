// Runs once as each Next.js server starts, before it handles any request.

export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    // Without an API key the app still runs, with the AI features off. Say so
    // once, up front, rather than only when someone tries one.
    const { dailyLimitProblem, hasClaudeApiKey } =
      await import("@/lib/ai/config");
    if (!hasClaudeApiKey()) {
      console.warn(
        "ANTHROPIC_API_KEY is not set, so the AI features are off. To turn " +
          "them on, add it to .env.local (see .env.example) and restart the server.",
      );
    }
    const limitProblem = dailyLimitProblem();
    if (limitProblem) console.warn(limitProblem);
  }
}
