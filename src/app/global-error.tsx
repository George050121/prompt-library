"use client";

import "./globals.css";

import { TriangleAlert } from "lucide-react";
import { useTransition } from "react";

import { errorDigest } from "@/components/errors/error-digest";
import { useReportError } from "@/components/errors/use-report-error";
import { buttonVariants } from "@/components/ui/button";
import { useTheme } from "@/hooks/use-theme";

// The last resort, shown when the root layout itself fails. It replaces the
// whole document, so it brings its own <html> and styles, and uses plain
// elements rather than anything that needs the app's providers. It renders in
// the browser, where an inline script wouldn't run, so the saved theme comes
// from useTheme: the system theme first, then the saved one.
export default function GlobalError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  const { theme } = useTheme();
  const [retrying, startRetry] = useTransition();
  const digest = errorDigest(error);
  useReportError(error);

  return (
    <html
      lang="en"
      data-theme={theme}
      className="h-full antialiased [--font-sans:system-ui,sans-serif]"
      suppressHydrationWarning
    >
      <head>
        <title>Something went wrong · Prompt Library</title>
      </head>
      <body className="flex min-h-full flex-col items-center justify-center gap-4 p-6 text-center">
        <div className="flex size-12 items-center justify-center rounded-xl bg-muted">
          <TriangleAlert className="size-6 text-muted-foreground" aria-hidden />
        </div>
        <div className="space-y-1">
          <h1 className="text-base font-medium">
            Prompt Library couldn’t load
          </h1>
          <p className="max-w-sm text-sm text-muted-foreground">
            Something went wrong on our side. Try again in a moment.
          </p>
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          <button
            type="button"
            className={buttonVariants()}
            onClick={() => startRetry(retry)}
            disabled={retrying}
          >
            {retrying ? "Trying again…" : "Try again"}
          </button>
          {/* A full page load, in case the app's own navigation is broken. */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href="/" className={buttonVariants({ variant: "outline" })}>
            All prompts
          </a>
        </div>
        {digest ? (
          <p className="text-xs text-muted-foreground">
            Error ID: <code className="font-mono">{digest}</code>
          </p>
        ) : null}
      </body>
    </html>
  );
}
