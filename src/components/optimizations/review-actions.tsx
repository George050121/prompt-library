"use client";

import { Check, Pencil, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLayoutEffect, useState, useTransition } from "react";
import { toast } from "sonner";

import { Button, buttonVariants } from "@/components/ui/button";
import {
  acceptOptimizationAction,
  discardOptimizationAction,
} from "@/lib/optimizations/actions";
import { editSuggestionHref } from "@/lib/optimizations/paths";
import type { DecisionFailure } from "@/lib/optimizations/service";

import { OptimizeButton } from "./optimize-button";

type Decision = "accept" | "discard";

/**
 * What to do with a pending suggestion: accept it as the prompt's new version,
 * edit it first, discard it, or ask Claude for another. Accepting or
 * discarding opens the prompt afterwards.
 */
export function ReviewActions({
  promptId,
  runId,
  goal,
  bodyLength,
  aiReady,
}: {
  promptId: string;
  runId: string;
  goal: string | null;
  /** The prompt's current text length, for trying again. */
  bodyLength: number;
  aiReady: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<Decision | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [, startNavigation] = useTransition();

  // Coming back to this page later (Back) starts fresh.
  useLayoutEffect(() => {
    return () => {
      setBusy(null);
      setError(null);
    };
  }, []);

  async function decide(decision: Decision) {
    if (busy) return;
    setBusy(decision);
    setError(null);
    try {
      if (decision === "accept") {
        const result = await acceptOptimizationAction(promptId, runId);
        if (!result.ok) return failed(result);
        const { version, changed } = result.data;
        if (changed) {
          toast.success(`Saved as version ${version}.`, {
            description:
              "To undo it, restore the earlier version from the prompt's history.",
          });
        } else {
          toast.success("Your prompt already matches this suggestion.");
        }
      } else {
        const result = await discardOptimizationAction(promptId, runId);
        if (!result.ok) return failed(result);
        toast.success("Suggestion discarded. Your prompt is unchanged.");
      }
    } catch {
      return failed(null);
    }
    // Stays busy until the prompt opens.
    startNavigation(() => router.push(`/prompts/${promptId}`));
  }

  /** Shows why it didn't work: `null` means the server couldn't be reached. */
  function failed(failure: DecisionFailure | null) {
    setBusy(null);
    if (!failure) {
      setError(
        "Couldn't reach the server. Check your connection and try again.",
      );
    } else if (failure.error === "decided") {
      setError(
        `This suggestion was already ${failure.status === "ACCEPTED" ? "accepted" : "discarded"}.`,
      );
      router.refresh();
    } else {
      setError(
        "This suggestion no longer exists. Its prompt may have been deleted.",
      );
    }
  }

  return (
    <div className="flex flex-col items-start gap-2 sm:items-end">
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => void decide("accept")} disabled={!!busy}>
          <Check data-icon="inline-start" aria-hidden />
          {busy === "accept" ? "Accepting…" : "Accept"}
        </Button>
        <Link
          href={editSuggestionHref(promptId, runId)}
          aria-disabled={busy ? true : undefined}
          className={buttonVariants({
            variant: "outline",
            className: busy ? "pointer-events-none opacity-50" : undefined,
          })}
        >
          <Pencil data-icon="inline-start" aria-hidden />
          Edit first
        </Link>
        <Button
          variant="outline"
          onClick={() => void decide("discard")}
          disabled={!!busy}
        >
          <X data-icon="inline-start" aria-hidden />
          {busy === "discard" ? "Discarding…" : "Discard"}
        </Button>
        <OptimizeButton
          promptId={promptId}
          bodyLength={bodyLength}
          ready={aiReady}
          disabled={!!busy}
          goal={goal}
          replaces={runId}
        />
      </div>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
