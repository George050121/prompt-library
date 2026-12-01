// Error monitoring with Sentry: errors on the server (src/instrumentation.ts)
// and in the browser (src/instrumentation-client.ts and the error boundaries).
// It's off unless NEXT_PUBLIC_SENTRY_DSN is set, and until then the browser
// never downloads the SDK.
//
// Only errors are sent: no performance tracing or session replays. And only
// what's needed to fix them: the error, where it happened, the browser, and
// the page's path. No cookies (the session cookie would let anyone act as the
// user), no IP addresses or user details, and nothing that could hold someone's
// prompts: request bodies, search queries, or the values of local variables.
import type { init } from "@sentry/nextjs";

/**
 * The DSN of the Sentry project, or undefined when monitoring is off. It isn't
 * a secret: it only lets you send errors to the project, and the browser needs
 * it to report its own. Next.js builds NEXT_PUBLIC_ values into the code, so
 * setting or changing it takes a new build (on Vercel, a redeploy).
 */
export const SENTRY_DSN =
  process.env.NEXT_PUBLIC_SENTRY_DSN?.trim() || undefined;

/**
 * Where the errors go and what they carry, the same on the server and in the
 * browser. Sentry collects all of these by default, so each is turned off.
 */
export function sentryOptions(dsn: string) {
  return {
    dsn,
    // "production" or "preview" on Vercel, so preview errors can be told apart.
    environment:
      process.env.NEXT_PUBLIC_VERCEL_ENV || process.env.NODE_ENV || undefined,
    // The commit, so each error shows which deploy it came from.
    release: process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA || undefined,
    tracesSampleRate: 0,
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: { request: { allow: ["user-agent"] }, response: false },
      httpBodies: [],
      urlQueryParams: false,
      stackFrameVariables: false,
      databaseQueryData: false,
      genAI: { inputs: false, outputs: false },
    },
  } satisfies Parameters<typeof init>[0];
}

/**
 * The origin the browser sends errors to, from the DSN, for the Content
 * Security Policy. Undefined without a DSN, or for one that isn't a URL.
 */
export function sentryOrigin(dsn: string | undefined): string | undefined {
  if (!dsn) return undefined;
  try {
    const url = new URL(dsn);
    return url.protocol === "https:" || url.protocol === "http:"
      ? url.origin
      : undefined;
  } catch {
    return undefined;
  }
}
