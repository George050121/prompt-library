"use client";

import {
  BookCopy,
  CopyPlus,
  FolderInput,
  History,
  MoreHorizontal,
  Pencil,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { unstable_rethrow, useRouter } from "next/navigation";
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
import { Button, buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLinkItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useShortcut } from "@/hooks/use-shortcut";
import { libraryPath } from "@/lib/library/paths";
import type { LibraryChoice } from "@/lib/library/types";
import { shorten } from "@/lib/format";
import {
  type ActionFailure,
  type ActionResult,
  copyToMyLibraryAction,
  deletePromptAction,
  duplicatePromptAction,
  restorePromptAction,
} from "@/lib/prompts/actions";
import { TRASH_DAYS } from "@/lib/prompts/trash";

import { CopyButton } from "./copy-button";
import { MoveToFolderDialog } from "./move-to-folder-dialog";

const OFFLINE = "Check your connection and try again.";

function failureMessage(failure: ActionFailure, task: string): string {
  if (failure.error === "not_found") {
    return "This prompt no longer exists. It may have been deleted.";
  }
  const reason = Object.values(failure.fieldErrors).flat()[0];
  return `Couldn't ${task} the prompt.${reason ? ` ${reason}` : ""}`;
}

/** Takes a just-deleted prompt back out of the trash, from the Undo toast. */
async function undoDelete(
  prompt: { id: string; title: string },
  openPrompt: () => void,
) {
  const toastId = `delete-${prompt.id}`;
  try {
    const result = await restorePromptAction(prompt.id);
    if (result.ok) {
      toast.success(`Restored “${shorten(prompt.title)}”`, {
        id: toastId,
        action: { label: "Open", onClick: openPrompt },
      });
    } else {
      toast.error("Couldn't undo. The prompt is no longer in the trash.", {
        id: toastId,
      });
    }
  } catch {
    toast.error(
      `Couldn't undo. ${OFFLINE} You can also restore it from the trash.`,
      { id: toastId },
    );
  }
}

/** Copy, Edit and the "More" menu on a prompt's page. */
export function PromptActions({
  prompt,
  libraries,
}: {
  prompt: {
    id: string;
    title: string;
    body: string;
    /** Its workspace, or null for the user's own library. */
    workspaceId: string | null;
    folder: { id: string; name: string } | null;
  };
  /** Where it can be moved to, for "Move to…". */
  libraries: LibraryChoice[];
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [moving, setMoving] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [duplicating, startDuplicate] = useTransition();
  const [copying, startCopy] = useTransition();
  const [deleting, startDelete] = useTransition();
  useShortcut("e", () => router.push(`/prompts/${prompt.id}/edit`));

  // Duplicating opens the copy by redirecting, which the client sees as a
  // thrown signal. unstable_rethrow lets that through, so only real failures
  // are shown here.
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

  // Copying a workspace's prompt opens the copy, in the user's own library.
  function copyToMyLibrary() {
    setError(null);
    startCopy(async () => {
      let result: ActionResult<{ id: string }>;
      try {
        result = await copyToMyLibraryAction(prompt.id);
      } catch {
        setError(`Couldn't copy the prompt. ${OFFLINE}`);
        return;
      }
      if (!result.ok) {
        setError(failureMessage(result, "copy"));
        return;
      }
      const copyId = result.data.id;
      toast.success(`Copied “${shorten(prompt.title)}” to your library`);
      startTransition(() => router.push(`/prompts/${copyId}`));
    });
  }

  function deletePrompt() {
    setError(null);
    startDelete(async () => {
      let result: ActionResult<null>;
      try {
        result = await deletePromptAction(prompt.id);
      } catch {
        setConfirmingDelete(false);
        setError(`Couldn't delete the prompt. ${OFFLINE}`);
        return;
      }
      if (!result.ok) {
        setConfirmingDelete(false);
        setError(failureMessage(result, "delete"));
        return;
      }
      toast(`Moved “${shorten(prompt.title)}” to the trash`, {
        id: `delete-${prompt.id}`,
        duration: 8000,
        action: {
          label: "Undo",
          onClick: () =>
            void undoDelete(prompt, () => router.push(`/prompts/${prompt.id}`)),
        },
      });
      // Leave the deleted prompt's page for its library. Replace it in the
      // history, so Back doesn't return to it. Updates after an await need
      // their own transition to stay part of this one.
      startTransition(() => {
        setConfirmingDelete(false);
        router.replace(libraryPath(prompt.workspaceId));
      });
    });
  }

  return (
    <div className="flex flex-col items-start gap-2 sm:items-end">
      <div className="flex flex-wrap gap-2">
        <CopyButton prompt={prompt} shortcut />
        <Link
          href={`/prompts/${prompt.id}/edit`}
          className={buttonVariants({ variant: "outline" })}
          aria-keyshortcuts="E"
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
                disabled={duplicating || copying || deleting}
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
            {prompt.workspaceId !== null ? (
              <DropdownMenuItem onClick={copyToMyLibrary}>
                <BookCopy />
                Copy to my library
              </DropdownMenuItem>
            ) : null}
            <DropdownMenuItem onClick={() => setMoving(true)}>
              <FolderInput />
              Move to…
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
        {duplicating ? "Duplicating…" : copying ? "Copying…" : ""}
      </p>
      {error ? (
        <p
          role="alert"
          className="max-w-xs text-sm text-destructive sm:text-right"
        >
          {error}
        </p>
      ) : null}

      <MoveToFolderDialog
        open={moving}
        onOpenChange={setMoving}
        prompts={[
          {
            id: prompt.id,
            title: prompt.title,
            workspaceId: prompt.workspaceId,
            folderId: prompt.folder?.id ?? null,
          },
        ]}
        libraries={libraries}
      />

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
              &ldquo;{prompt.title}&rdquo; moves to the trash. You can restore
              it from there for {TRASH_DAYS} days.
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
