// Runs once as each Next.js server starts, before it handles any request.

export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    // Fail fast: without an API key, stop here with one clear message rather
    // than starting a server whose AI features all fail.
    const { readClaudeConfig } = await import("@/lib/ai/config");
    readClaudeConfig();
  }
}
