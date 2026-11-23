"use client";

import { startTransition, useId, useState, useTransition } from "react";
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
import type { FolderNode } from "@/lib/folder-tree";
import { deleteFolderAction } from "@/lib/folders/actions";
import type { FolderDeleteOption } from "@/lib/folders/schemas";
import type { DeleteFolderResult } from "@/lib/folders/service";
import { pluralize, shorten } from "@/lib/format";
import { TRASH_DAYS } from "@/lib/prompts/trash";

const OFFLINE = "Check your connection and try again.";

/** Prompts in a folder and all its subfolders. */
function totalPrompts(folder: FolderNode): number {
  return folder.children.reduce(
    (sum, child) => sum + totalPrompts(child),
    folder.promptCount,
  );
}

/** Subfolders at every level below a folder. */
function totalSubfolders(folder: FolderNode): number {
  return folder.children.reduce(
    (sum, child) => sum + 1 + totalSubfolders(child),
    0,
  );
}

const joinCounts = (parts: (string | false)[]) =>
  parts.filter(Boolean).join(" and ");

/** "Deleted “Work”. 3 prompts and 1 folder moved to “Projects”." */
export function deletedMessage(
  name: string,
  destination: string,
  { contents, prompts, subfolders }: DeleteFolderResult,
): string {
  const deleted = `Deleted “${shorten(name)}”.`;
  if (contents === "trash") {
    return prompts > 0
      ? `${deleted} ${pluralize(prompts, "prompt")} moved to the trash.`
      : deleted;
  }
  const moved = joinCounts([
    prompts > 0 && pluralize(prompts, "prompt"),
    subfolders > 0 && pluralize(subfolders, "folder"),
  ]);
  return moved ? `${deleted} ${moved} moved to ${destination}.` : deleted;
}

/**
 * Asks before deleting a folder. If there's anything in it, it also asks what
 * to do with that: keep it by moving it up a level (the default), or delete it
 * with the folder, which moves the prompts to the trash.
 */
export function DeleteFolderDialog({
  folder,
  parent,
  open,
  onOpenChange,
  onDeleted,
}: {
  folder: FolderNode | null;
  /** The folder's parent, or null at the top level. */
  parent: { id: string; name: string } | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called once the folder is gone, inside a transition. */
  onDeleted: (contents: FolderDeleteOption) => void;
}) {
  const [contents, setContents] = useState<FolderDeleteOption>("move");
  const [error, setError] = useState<string | null>(null);
  const [deleting, startDelete] = useTransition();
  const optionsName = useId();

  if (!folder) return null;

  const name = shorten(folder.name);
  const destination = parent ? `“${shorten(parent.name)}”` : "the top level";
  const prompts = totalPrompts(folder);
  const subfolders = totalSubfolders(folder);
  const isEmpty = prompts === 0 && subfolders === 0;
  const choice = isEmpty ? "move" : contents;

  function close(next: boolean) {
    if (deleting) return;
    onOpenChange(next);
    if (!next) {
      setContents("move");
      setError(null);
    }
  }

  function confirm() {
    if (!folder) return;
    const { name: folderName, id } = folder;
    setError(null);
    startDelete(async () => {
      let message: string | null = null;
      try {
        const result = await deleteFolderAction(id, { contents: choice });
        if (result.ok) {
          toast(deletedMessage(folderName, destination, result.data), {
            id: `delete-folder-${id}`,
          });
        } else if (result.error === "not_found") {
          message = "This folder no longer exists. It may have been deleted.";
        } else {
          message =
            Object.values(result.fieldErrors).flat()[0] ??
            "Couldn't delete the folder.";
        }
      } catch {
        message = `Couldn't delete the folder. ${OFFLINE}`;
      }
      // Updates after an await need their own transition to stay part of this one.
      startTransition(() => {
        if (message) {
          setError(message);
          return;
        }
        onOpenChange(false);
        setContents("move");
        onDeleted(choice);
      });
    });
  }

  const options: {
    value: FolderDeleteOption;
    label: string;
    hint: string;
  }[] = [
    {
      value: "move",
      label: "Keep what’s inside",
      hint: `Its prompts and subfolders move to ${destination}.`,
    },
    {
      value: "trash",
      label: "Delete what’s inside",
      hint: [
        prompts > 0 &&
          `${pluralize(prompts, "prompt")} ${prompts === 1 ? "moves" : "move"} to the trash, where ${prompts === 1 ? "it" : "they"} can be restored for ${TRASH_DAYS} days, outside any folder.`,
        subfolders > 0 &&
          `${pluralize(subfolders, "subfolder")} ${subfolders === 1 ? "is" : "are"} deleted.`,
      ]
        .filter(Boolean)
        .join(" "),
    },
  ];

  return (
    <AlertDialog open={open} onOpenChange={close}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete “{name}”?</AlertDialogTitle>
          <AlertDialogDescription>
            {isEmpty
              ? "This folder is empty."
              : `It has ${joinCounts([
                  prompts > 0 && pluralize(prompts, "prompt"),
                  subfolders > 0 && pluralize(subfolders, "subfolder"),
                ])}. What should happen to ${prompts + subfolders === 1 ? "it" : "them"}?`}
          </AlertDialogDescription>
        </AlertDialogHeader>

        {isEmpty ? null : (
          <fieldset className="space-y-2" disabled={deleting}>
            <legend className="sr-only">What happens to what’s inside</legend>
            {options.map((option) => (
              <label
                key={option.value}
                className="flex cursor-pointer gap-3 rounded-lg border p-3 text-sm has-checked:border-primary has-checked:bg-muted/50"
              >
                <input
                  type="radio"
                  name={optionsName}
                  value={option.value}
                  checked={contents === option.value}
                  onChange={() => setContents(option.value)}
                  className="mt-0.5 accent-primary"
                />
                <span className="space-y-0.5">
                  <span className="block font-medium">{option.label}</span>
                  <span className="block text-muted-foreground">
                    {option.hint}
                  </span>
                </span>
              </label>
            ))}
          </fieldset>
        )}

        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}

        <AlertDialogFooter>
          <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            onClick={confirm}
            disabled={deleting}
          >
            {deleting ? "Deleting…" : "Delete folder"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
