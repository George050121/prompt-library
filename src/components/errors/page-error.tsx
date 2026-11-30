"use client";

import { RotateCw, TriangleAlert } from "lucide-react";
import { usePathname } from "next/navigation";
import { useTransition } from "react";

import { AllPromptsLink, EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";

/**
 * The id Next.js gives an error thrown on the server, to find it in the
 * server's logs. The message itself is hidden in production.
 */
export function errorDigest(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null) return undefined;
  const digest = (error as { digest?: unknown }).digest;
  return typeof digest === "string" && digest !== "" ? digest : undefined;
}

/**
 * What an error boundary shows when a page fails to load: try again, or go
 * back to the library. React already logs the error to the console.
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
