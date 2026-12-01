"use client";

import { RotateCcw, Trash2 } from "lucide-react";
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
import { pluralize, shorten } from "@/lib/format";
import {
  deletePromptForeverAction,
  restorePromptAction,
} from "@/lib/prompts/actions";

const OFFLINE = "Check your connection and try again.";
const GONE = "This prompt is no longer in the trash.";

/** Restore and Delete forever, for one prompt on the trash page. */
export function TrashItemActions({
  prompt,
}: {
  prompt: { id: string; title: string; versionCount: number };
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [restoring, startRestore] = useTransition();
  const [deleting, startDelete] = useTransition();
  const busy = restoring || deleting;
  const title = shorten(prompt.title);

  // Both actions refresh the trash on success, which takes the prompt off it.
  function restore() {
    setError(null);
    startRestore(async () => {
      try {
        const result = await restorePromptAction(prompt.id);
        if (!result.ok) return setError(GONE);
        toast.success(`Restored “${title}”`, {
          action: {
            label: "Open",
            onClick: () => router.push(`/prompts/${prompt.id}`),
          },
        });
      } catch {
        setError(`Couldn't restore it. ${OFFLINE}`);
      }
    });
  }

  function deleteForever() {
    setError(null);
    startDelete(async () => {
      let message: string | null = null;
      try {
        const result = await deletePromptForeverAction(prompt.id);
        if (result.ok) toast(`Deleted “${title}” for good`);
        else message = GONE;
      } catch {
        message = `Couldn't delete it. ${OFFLINE}`;
      }
      // Updates after an await need their own transition to stay part of this one.
      startTransition(() => {
        setConfirming(false);
        setError(message);
      });
    });
  }

  return (
    <div className="flex shrink-0 flex-col items-start gap-1 sm:items-end">
      <div className="flex gap-2">
        {/* The labels name the prompt, since every row has these buttons. */}
        <Button
          variant="outline"
          size="sm"
          onClick={restore}
          disabled={busy}
          aria-label={restoring ? "Restoring…" : `Restore “${prompt.title}”`}
        >
          <RotateCcw data-icon="inline-start" aria-hidden />
          {restoring ? "Restoring…" : "Restore"}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="text-destructive hover:bg-destructive/10 hover:text-destructive"
          onClick={() => setConfirming(true)}
          disabled={busy}
          aria-label={`Delete forever: “${prompt.title}”`}
        >
          <Trash2 data-icon="inline-start" aria-hidden />
          Delete forever
        </Button>
      </div>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}

      <AlertDialog
        open={confirming}
        onOpenChange={(open) => {
          if (!deleting) setConfirming(open);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this prompt forever?</AlertDialogTitle>
            <AlertDialogDescription>
              &ldquo;{prompt.title}&rdquo; and its{" "}
              {pluralize(prompt.versionCount, "version")} will be deleted for
              good. This can&rsquo;t be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={deleteForever}
              disabled={deleting}
            >
              {deleting ? "Deleting…" : "Delete forever"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
