"use client";

import { RotateCw, TriangleAlert } from "lucide-react";
import { usePathname } from "next/navigation";
import { useTransition } from "react";

import { AllPromptsLink, EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";

import { errorDigest } from "./error-digest";
import { useReportError } from "./use-report-error";

/**
 * What an error boundary shows when a page fails to load: try again, or go
 * back to the library. React already logs the error to the console, and it's
 * reported to Sentry if monitoring is on.
 */
export function PageError({
  error,
  retry,
}: {
  error: unknown;
  /** Fetches the page again and shows it if it works this time. */
  retry: () => void;
}) {
  const pathname = usePathname();
  const [retrying, startRetry] = useTransition();
  const digest = errorDigest(error);
  useReportError(error);

  return (
    <EmptyState
      icon={TriangleAlert}
      heading="h1"
      title="This page couldn’t load"
      description="Something went wrong on our side. Try again, or go back to your library."
    >
      <div className="flex flex-wrap justify-center gap-2">
        <Button onClick={() => startRetry(retry)} disabled={retrying}>
          <RotateCw
            data-icon="inline-start"
            aria-hidden
            className={retrying ? "animate-spin" : undefined}
          />
          {retrying ? "Trying again…" : "Try again"}
        </Button>
        {pathname === "/" ? null : <AllPromptsLink />}
      </div>
      {digest ? (
        <p className="text-xs text-muted-foreground">
          Error ID: <code className="font-mono">{digest}</code>
        </p>
      ) : null}
    </EmptyState>
  );
}
