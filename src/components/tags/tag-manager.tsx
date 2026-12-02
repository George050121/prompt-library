"use client";

import {
  GitMerge,
  Hash,
  MoreHorizontal,
  Pencil,
  Search,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { startTransition, useId, useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import { AllPromptsLink, EmptyState } from "@/components/empty-state";
import { InlineNameInput } from "@/components/inline-name-input";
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
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { pluralize } from "@/lib/format";
import type { ActionFailure } from "@/lib/prompts/actions";
import {
  deleteTagAction,
  mergeTagsAction,
  renameTagAction,
} from "@/lib/tags/actions";
import { TAG_LIMITS } from "@/lib/tags/names";
import type { TagWithCount } from "@/lib/tags/service";

const OFFLINE = "Check your connection and try again.";

function failureMessage(failure: ActionFailure, task: string): string {
  if (failure.error === "not_found") {
    return "This tag no longer exists. It may have been deleted.";
  }
  return Object.values(failure.fieldErrors).flat()[0] ?? `Couldn't ${task} it.`;
}

/**
 * Every tag with how many prompts have it, to keep them tidy: rename a tag,
 * merge it into another, or delete it. Typing in the box above filters them.
 */
export function TagManager({
  tags,
  workspaceId = null,
}: {
  tags: TagWithCount[];
  /** The workspace the tags are in, or null for the user's own library. */
  workspaceId?: string | null;
}) {
  const filterId = useId();
  const [filter, setFilter] = useState("");
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [merging, setMerging] = useState<TagWithCount | null>(null);
  const [deleting, setDeleting] = useState<TagWithCount | null>(null);
  // Rename puts a text box in the row and focuses it. The menu mustn't then
  // move focus back to its button as it closes.
  const keepFocus = useRef(false);

  if (tags.length === 0) {
    return (
      <EmptyState
        icon={Hash}
        title="No tags yet"
        description="Add tags to a prompt in its form. They show up here, ready to tidy."
      >
        {workspaceId === null ? <AllPromptsLink /> : null}
      </EmptyState>
    );
  }

  const search = filter.trim().replace(/^#/, "").toLowerCase();
  const shown = search ? tags.filter((tag) => tag.name.includes(search)) : tags;

  async function rename(id: string, name: string): Promise<string | null> {
    try {
      const result = await renameTagAction(id, { name });
      if (!result.ok) return failureMessage(result, "rename");
      startTransition(() => setRenamingId(null));
      return null;
    } catch {
      return `Couldn't rename the tag. ${OFFLINE}`;
    }
  }

  return (
    <div className="space-y-4">
      <div className="relative max-w-sm">
        <Label htmlFor={filterId} className="sr-only">
          Filter tags
        </Label>
        <Search
          className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden
        />
        <Input
          id={filterId}
          type="search"
          placeholder="Filter tags"
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
          className="pl-8"
        />
      </div>

      {shown.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No tags match “{filter.trim()}”.
        </p>
      ) : (
        <ul
          aria-label="Tags"
          className="divide-y overflow-hidden rounded-xl border bg-card"
        >
          {shown.map((tag) => (
            <li
              key={tag.id}
              className="flex min-h-12 items-center gap-3 px-4 py-2"
            >
              {renamingId === tag.id ? (
                <div className="min-w-0 flex-1">
                  <InlineNameInput
                    label={`New name for #${tag.name}`}
                    defaultValue={tag.name}
                    maxLength={TAG_LIMITS.name}
                    onSubmit={(name) => rename(tag.id, name)}
                    onCancel={() => setRenamingId(null)}
                  />
                </div>
              ) : (
                <Link
                  href={`/tags/${tag.id}`}
                  className="min-w-0 flex-1 truncate font-medium hover:underline"
                >
                  #{tag.name}
                </Link>
              )}
              <span className="shrink-0 text-sm text-muted-foreground tabular-nums">
                {pluralize(tag.promptCount, "prompt")}
              </span>
              <DropdownMenu
                onOpenChange={(open) => {
                  if (open) keepFocus.current = false;
                }}
              >
                <DropdownMenuTrigger
                  render={
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`More for #${tag.name}`}
                    />
                  }
                >
                  <MoreHorizontal aria-hidden />
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="end"
                  className="w-44"
                  finalFocus={() => !keepFocus.current}
                >
                  <DropdownMenuItem
                    onClick={() => {
                      keepFocus.current = true;
                      setRenamingId(tag.id);
                    }}
                  >
                    <Pencil />
                    Rename
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    disabled={tags.length < 2}
                    onClick={() => setMerging(tag)}
                  >
                    <GitMerge />
                    Merge into…
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    variant="destructive"
                    onClick={() => setDeleting(tag)}
                  >
                    <Trash2 />
                    Delete
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </li>
          ))}
        </ul>
      )}

      <MergeTagDialog
        tag={merging}
        tags={tags}
        onClose={() => setMerging(null)}
      />
      <DeleteTagDialog tag={deleting} onClose={() => setDeleting(null)} />
    </div>
  );
}

/** Picks the tag to merge one into. */
function MergeTagDialog({
  tag,
  tags,
  onClose,
}: {
  tag: TagWithCount | null;
  tags: TagWithCount[];
  onClose: () => void;
}) {
  const selectId = useId();
  const [targetId, setTargetId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [merging, startMerge] = useTransition();
  const others = tags.filter((other) => other.id !== tag?.id);
  const target = others.find((other) => other.id === targetId);

  function close() {
    if (merging) return;
    onClose();
    setTargetId("");
    setError(null);
  }

  function merge() {
    if (!tag || !target) return;
    const source = tag;
    setError(null);
    startMerge(async () => {
      let message: string | null = null;
      try {
        const result = await mergeTagsAction(source.id, {
          targetId: target.id,
        });
        if (result.ok) {
          toast.success(
            `Merged #${source.name} into #${target.name}${
              result.data.prompts > 0
                ? `. ${pluralize(result.data.prompts, "prompt")} now ${result.data.prompts === 1 ? "has" : "have"} #${target.name}.`
                : "."
            }`,
          );
        } else {
          message = failureMessage(result, "merge");
        }
      } catch {
        message = `Couldn't merge the tags. ${OFFLINE}`;
      }
      // Updates after an await need their own transition to stay part of this one.
      startTransition(() => {
        if (message) setError(message);
        else {
          onClose();
          setTargetId("");
        }
      });
    });
  }

  return (
    <Dialog open={tag !== null} onOpenChange={(open) => !open && close()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Merge #{tag?.name} into…</DialogTitle>
          <DialogDescription>
            Prompts with #{tag?.name} get the tag you choose, and #{tag?.name}{" "}
            is deleted.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Label htmlFor={selectId}>Merge into</Label>
          <NativeSelect
            id={selectId}
            value={targetId}
            onChange={(event) => setTargetId(event.target.value)}
            className="w-full"
          >
            <NativeSelectOption value="">Choose a tag</NativeSelectOption>
            {others.map((other) => (
              <NativeSelectOption key={other.id} value={other.id}>
                #{other.name} ({pluralize(other.promptCount, "prompt")})
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
        <DialogFooter>
          <Button variant="outline" onClick={close} disabled={merging}>
            Cancel
          </Button>
          <Button onClick={merge} disabled={!target || merging}>
            {merging ? "Merging…" : "Merge"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Asks before deleting a tag, saying how many prompts lose it. */
function DeleteTagDialog({
  tag,
  onClose,
}: {
  tag: TagWithCount | null;
  onClose: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [deleting, startDelete] = useTransition();

  function close() {
    if (deleting) return;
    onClose();
    setError(null);
  }

  function confirm() {
    if (!tag) return;
    const deleted = tag;
    setError(null);
    startDelete(async () => {
      let message: string | null = null;
      try {
        const result = await deleteTagAction(deleted.id);
        if (result.ok) toast(`Deleted #${deleted.name}.`);
        else message = failureMessage(result, "delete");
      } catch {
        message = `Couldn't delete the tag. ${OFFLINE}`;
      }
      // Updates after an await need their own transition to stay part of this one.
      startTransition(() => {
        if (message) setError(message);
        else onClose();
      });
    });
  }

  const count = tag?.promptCount ?? 0;
  return (
    <AlertDialog open={tag !== null} onOpenChange={(open) => !open && close()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete #{tag?.name}?</AlertDialogTitle>
          <AlertDialogDescription>
            {count > 0
              ? `It’s on ${pluralize(count, "prompt")}. ${count === 1 ? "It keeps" : "They keep"} everything else.`
              : "No prompts have it."}
          </AlertDialogDescription>
        </AlertDialogHeader>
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
            {deleting ? "Deleting…" : "Delete tag"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
