import type { Instrumentation } from "next";

import { SENTRY_DSN, sentryOptions } from "@/lib/monitoring";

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

  // Error monitoring, if it's set up (see src/lib/monitoring.ts).
  if (SENTRY_DSN) {
    const Sentry = await import("@sentry/nextjs");
    Sentry.init(sentryOptions(SENTRY_DSN));
  }
}

/**
 * Reports errors thrown on the server, in pages, server actions, route
 * handlers and the proxy, to Sentry when monitoring is on. The browser shows
 * these with an Error ID (the digest), which Sentry records too.
 */
export const onRequestError: Instrumentation.onRequestError = async (
  ...args
) => {
  if (!SENTRY_DSN) return;
  const Sentry = await import("@sentry/nextjs");
  Sentry.captureRequestError(...args);
};
