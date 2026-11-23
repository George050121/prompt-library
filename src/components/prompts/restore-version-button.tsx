"use client";

import { RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import { startTransition, useState, useTransition } from "react";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { restoreVersionAction } from "@/lib/prompts/actions";
import { historyHref, type HistoryView } from "@/lib/prompts/history-params";

/**
 * Restores an old version after asking, then opens the new current version,
 * which is a copy of it.
 */
export function RestoreVersionButton({
  promptId,
  version,
  view,
}: {
  promptId: string;
  version: number;
  view: HistoryView;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [restoring, startRestore] = useTransition();

  function restore() {
    setError(null);
    startRestore(async () => {
      let result;
      try {
        result = await restoreVersionAction(promptId, version);
      } catch {
        setError(
          "Couldn't restore this version. Check your connection and try again.",
        );
        return;
      }
      if (!result.ok) {
        setError("This prompt or version no longer exists.");
        return;
      }
      const current = result.data.version;
      toast.success(
        result.data.restored
          ? `Restored version ${version} as version ${current}.`
          : `The prompt already matches version ${version}.`,
      );
      // Updates after an await need their own transition to stay part of this one.
      startTransition(() => {
        setOpen(false);
        router.replace(historyHref(promptId, { version: current, view }), {
          scroll: false,
        });
      });
    });
  }

  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        <RotateCcw data-icon="inline-start" aria-hidden />
        Restore this version
      </Button>
      <AlertDialog
        open={open}
        onOpenChange={(next) => {
          if (restoring) return;
          setOpen(next);
          if (!next) setError(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Restore version {version}?</AlertDialogTitle>
            <AlertDialogDescription>
              Its title and text become the current prompt, saved as a new
              version. Nothing in the history is changed or deleted.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={restoring}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={restore} disabled={restoring}>
              {restoring ? "Restoring…" : "Restore"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
