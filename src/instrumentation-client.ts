import { config } from "zod";

import { SENTRY_DSN, sentryOptions } from "@/lib/monitoring";

// Runs in the browser before the app starts.

// Zod checks whether it may compile its parsers with Function(""), which the
// Content Security Policy blocks, as it should. Zod catches that, but the
// browser still reports a violation on every page, so Zod doesn't try.
config({ jitless: true });

// Monitoring (see src/lib/monitoring.ts).
// Sentry then reports uncaught errors and failed promises on its own; errors
// that an error boundary catches are reported by useReportError.
//
// The SDK loads after the page rather than with it, so the app starts just as
// fast, and without a DSN it's never downloaded at all.
if (SENTRY_DSN) {
  const dsn = SENTRY_DSN;
  void import("@/lib/sentry-client").then((Sentry) =>
    Sentry.init(sentryOptions(dsn)),
  );
}
