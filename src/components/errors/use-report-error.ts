"use client";

import { useEffect } from "react";

import { SENTRY_DSN } from "@/lib/monitoring";

import { errorDigest } from "./error-digest";

/**
 * Reports an error that an error boundary caught to Sentry, when monitoring is
 * on (see src/lib/monitoring.ts). React doesn't pass caught errors on to the
 * browser's error handlers, so Sentry wouldn't see them otherwise.
 *
 * Errors with a digest were thrown on the server, which reported them already
 * (onRequestError in src/instrumentation.ts), so they're left out here.
 */
export function useReportError(error: unknown) {
  useEffect(() => {
    if (!SENTRY_DSN || errorDigest(error)) return;
    void import("@/lib/sentry-client").then((Sentry) =>
      Sentry.captureException(error),
    );
  }, [error]);
}
