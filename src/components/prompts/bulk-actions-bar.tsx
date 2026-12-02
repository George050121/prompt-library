"use client";

import { FolderInput, Shapes, Tag, Trash2, X } from "lucide-react";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { pluralize } from "@/lib/format";
import type { LibraryChoice } from "@/lib/library/types";
import {
  type ActionResult,
  addTagToPromptsAction,
  deletePromptsAction,
  restorePromptsAction,
  setPromptsCategoryAction,
} from "@/lib/prompts/actions";
import type { PromptFormOptions } from "@/lib/prompts/form-values";
import type { AddTagResult, PromptDTO } from "@/lib/prompts/service";
import { TRASH_DAYS } from "@/lib/prompts/trash";

import { MoveToFolderDialog } from "./move-to-folder-dialog";
import { CategoryBadge } from "./prompt-meta";

const OFFLINE = "Check your connection and try again.";
const GONE = "These prompts no longer exist. They may have been deleted.";

/** "Added #email to 2 prompts. 1 already had it." */
export function tagMessage(tag: string, result: AddTagResult): string {
  const parts = [
    result.added > 0
      ? `Added #${tag} to ${pluralize(result.added, "prompt")}.`
      : `Nothing to add.`,
    result.alreadyTagged > 0 &&
      `${pluralize(result.alreadyTagged, "prompt")} already had it.`,
    result.full > 0 &&
      `${pluralize(result.full, "prompt")} already ${result.full === 1 ? "has" : "have"} the most tags allowed.`,
  ];
  return parts.filter(Boolean).join(" ");
}

function failure(result: Exclude<ActionResult<unknown>, { ok: true }>) {
  return result.error === "not_found"
    ? GONE
    : (Object.values(result.fieldErrors).flat()[0] ??
        "Something went wrong. Try again.");
}

/**
 * What can be done to the prompts selected in the list: move them, add a tag,
 * set their category or move them to the trash. Each clears the selection
 * once it's done.
 */
export function BulkActionsBar({
  selected,
  options,
  libraries,
  onDone,
}: {
  selected: PromptDTO[];
  /** The page's library's categories and tags. */
  options: PromptFormOptions;
  /** Where the prompts can be moved to. */
  libraries: LibraryChoice[];
  /** Clears the selection. */
  onDone: () => void;
}) {
  const [moving, setMoving] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [working, startWork] = useTransition();
  const ids = selected.map((prompt) => prompt.id);
  const count = pluralize(selected.length, "prompt");

  /** Runs an action, shows the outcome, and clears the selection on success. */
  function run<T>(
    action: () => Promise<ActionResult<T>>,
    success: (data: T) => void,
    task: string,
  ) {
    startWork(async () => {
      try {
        const result = await action();
        if (!result.ok) {
          toast.error(failure(result));
          return;
        }
        success(result.data);
        // Updates after an await need their own transition to stay part of this one.
        startTransition(onDone);
      } catch {
        toast.error(`Couldn't ${task}. ${OFFLINE}`);
      }
    });
  }

  function addTag(tag: { id: string; name: string }) {
    run(
      () => addTagToPromptsAction({ ids, tagId: tag.id }),
      (result) => toast.success(tagMessage(tag.name, result)),
      "add the tag",
    );
  }

  function setCategory(category: { id: string; name: string } | null) {
    run(
      () => setPromptsCategoryAction({ ids, categoryId: category?.id ?? null }),
      (changed) =>
        toast.success(
          category
            ? `Set the category of ${pluralize(changed, "prompt")} to ${category.name}.`
            : `Removed the category from ${pluralize(changed, "prompt")}.`,
        ),
      "set the category",
    );
  }

  function deleteSelected() {
    const deleted = [...ids];
    run(
      () => deletePromptsAction({ ids: deleted }),
      (changed) => {
        setConfirmingDelete(false);
        toast(`Moved ${pluralize(changed, "prompt")} to the trash`, {
          duration: 8000,
          action: { label: "Undo", onClick: () => void undo(deleted) },
        });
      },
      "delete them",
    );
  }

  return (
    <>
      <div
        role="toolbar"
        aria-label={`Actions for ${count}`}
        className="sticky bottom-4 z-10 mx-auto flex w-fit max-w-full flex-wrap items-center gap-1 rounded-xl border bg-background p-1.5 shadow-lg"
      >
        <span className="px-2 text-sm font-medium tabular-nums">
          {selected.length} selected
        </span>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setMoving(true)}
          disabled={working}
        >
          <FolderInput data-icon="inline-start" aria-hidden />
          Move to…
        </Button>

        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                variant="ghost"
                size="sm"
                disabled={working || options.tags.length === 0}
              />
            }
          >
            <Tag data-icon="inline-start" aria-hidden />
            Add tag
          </DropdownMenuTrigger>
          <DropdownMenuContent className="max-h-72 w-48" side="top">
            {options.tags.map((tag) => (
              <DropdownMenuItem key={tag.id} onClick={() => addTag(tag)}>
                #{tag.name}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>

        <DropdownMenu>
          <DropdownMenuTrigger
            render={<Button variant="ghost" size="sm" disabled={working} />}
          >
            <Shapes data-icon="inline-start" aria-hidden />
            Set category
          </DropdownMenuTrigger>
          <DropdownMenuContent className="max-h-72 w-52" side="top">
            {options.categories.map((category) => (
              <DropdownMenuItem
                key={category.id}
                aria-label={category.name}
                onClick={() => setCategory(category)}
              >
                <CategoryBadge category={category} />
              </DropdownMenuItem>
            ))}
            {options.categories.length > 0 ? <DropdownMenuSeparator /> : null}
            <DropdownMenuItem onClick={() => setCategory(null)}>
              No category
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <Button
          variant="ghost"
          size="sm"
          className="text-destructive hover:bg-destructive/10 hover:text-destructive"
          onClick={() => setConfirmingDelete(true)}
          disabled={working}
        >
          <Trash2 data-icon="inline-start" aria-hidden />
          Delete
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Clear selection"
          onClick={onDone}
          disabled={working}
        >
          <X aria-hidden />
        </Button>
      </div>

      <MoveToFolderDialog
        open={moving}
        onOpenChange={setMoving}
        prompts={selected.map((prompt) => ({
          id: prompt.id,
          title: prompt.title,
          workspaceId: prompt.workspaceId,
          folderId: prompt.folder?.id ?? null,
        }))}
        libraries={libraries}
        onMoved={onDone}
      />

      <AlertDialog
        open={confirmingDelete}
        onOpenChange={(open) => {
          if (!working) setConfirmingDelete(open);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {count}?</AlertDialogTitle>
            <AlertDialogDescription>
              {selected.length === 1 ? "It moves" : "They move"} to the trash.
              You can restore {selected.length === 1 ? "it" : "them"} from there
              for {TRASH_DAYS} days.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={working}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={deleteSelected}
              disabled={working}
            >
              {working ? "Deleting…" : "Move to trash"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

/** Takes just-deleted prompts back out of the trash, from the Undo toast. */
async function undo(ids: string[]) {
  try {
    const result = await restorePromptsAction({ ids });
    if (result.ok) {
      toast.success(`Restored ${pluralize(result.data, "prompt")}`);
    } else {
      toast.error("Couldn't undo. The prompts are no longer in the trash.");
    }
  } catch {
    toast.error(
      `Couldn't undo. ${OFFLINE} You can also restore them from the trash.`,
    );
  }
}
