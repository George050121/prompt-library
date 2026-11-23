"use client";

import {
  CopyPlus,
  FolderInput,
  History,
  MoreHorizontal,
  Pencil,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { useState, useTransition } from "react";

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
import { Button, buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLinkItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  type ActionFailure,
  deletePromptAndOpenLibraryAction,
  duplicatePromptAction,
} from "@/lib/prompts/actions";

import { CopyButton } from "./copy-button";

const OFFLINE = "Check your connection and try again.";

function failureMessage(failure: ActionFailure, task: string): string {
  if (failure.error === "not_found") {
    return "This prompt no longer exists. It may have been deleted.";
  }
  const reason = Object.values(failure.fieldErrors).flat()[0];
  return `Couldn't ${task} the prompt.${reason ? ` ${reason}` : ""}`;
}

function ComingSoon() {
  return (
    <span className="ml-auto text-xs text-muted-foreground">Coming soon</span>
  );
}

/** Copy, Edit and the "More" menu on a prompt's page. */
export function PromptActions({
  prompt,
}: {
  prompt: { id: string; title: string; body: string };
}) {
  const [error, setError] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [duplicating, startDuplicate] = useTransition();
  const [deleting, startDelete] = useTransition();

  // Both actions open another page when they succeed, by redirecting, which
  // the client sees as a thrown signal. unstable_rethrow lets that through, so
  // only real failures are shown here.
  function duplicate() {
    setError(null);
    startDuplicate(async () => {
      try {
        setError(
          failureMessage(await duplicatePromptAction(prompt.id), "duplicate"),
        );
      } catch (caught) {
        unstable_rethrow(caught);
        setError(`Couldn't duplicate the prompt. ${OFFLINE}`);
      }
    });
  }

  function deletePrompt() {
    setError(null);
    startDelete(async () => {
      try {
        const failure = await deletePromptAndOpenLibraryAction(prompt.id);
        setConfirmingDelete(false);
        setError(failureMessage(failure, "delete"));
      } catch (caught) {
        unstable_rethrow(caught);
        setConfirmingDelete(false);
        setError(`Couldn't delete the prompt. ${OFFLINE}`);
      }
    });
  }

  return (
    <div className="flex flex-col items-start gap-2 sm:items-end">
      <div className="flex flex-wrap gap-2">
        <CopyButton prompt={prompt} />
        <Link
          href={`/prompts/${prompt.id}/edit`}
          className={buttonVariants({ variant: "outline" })}
        >
          <Pencil data-icon="inline-start" aria-hidden />
          Edit
        </Link>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                variant="outline"
                size="icon"
                aria-label="More actions"
                disabled={duplicating || deleting}
              />
            }
          >
            <MoreHorizontal aria-hidden />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuItem onClick={duplicate}>
              <CopyPlus />
              Duplicate
            </DropdownMenuItem>
            {/* The "Move to…" dialog comes in PRO-20. Edit can change the folder meanwhile. */}
            <DropdownMenuItem disabled>
              <FolderInput />
              Move to folder…
              <ComingSoon />
            </DropdownMenuItem>
            <DropdownMenuLinkItem
              closeOnClick
              render={<Link href={`/prompts/${prompt.id}/history`} />}
            >
              <History />
              Version history
            </DropdownMenuLinkItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              variant="destructive"
              onClick={() => setConfirmingDelete(true)}
            >
              <Trash2 />
              Delete…
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <p role="status" className="text-sm text-muted-foreground empty:hidden">
        {duplicating ? "Duplicating…" : ""}
      </p>
      {error ? (
        <p
          role="alert"
          className="max-w-xs text-sm text-destructive sm:text-right"
        >
          {error}
        </p>
      ) : null}

      <AlertDialog
        open={confirmingDelete}
        onOpenChange={(open) => {
          if (!deleting) setConfirmingDelete(open);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this prompt?</AlertDialogTitle>
            <AlertDialogDescription>
              &ldquo;{prompt.title}&rdquo; moves to the trash. A trash view to
              restore deleted prompts is coming soon.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={deletePrompt}
              disabled={deleting}
            >
              {deleting ? "Deleting…" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
