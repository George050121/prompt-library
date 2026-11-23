"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";

import {
  type Destination,
  FolderPickerDialog,
} from "@/components/folders/folder-picker-dialog";
import type { FolderOption } from "@/lib/folder-tree";
import { pluralize, shorten } from "@/lib/format";
import { movePromptsAction } from "@/lib/prompts/actions";

const OFFLINE = "Check your connection and try again.";

/** A prompt to move, with the folder it's in now (null for none). */
export type MovablePrompt = {
  id: string;
  title: string;
  folderId: string | null;
};

/** "Moved “Follow-up email” to “Work / Emails”." */
export function movedMessage(
  prompts: MovablePrompt[],
  count: number,
  destination: Destination,
): string {
  const what =
    prompts.length === 1 && prompts[0]
      ? `“${shorten(prompts[0].title)}”`
      : pluralize(count, "prompt");
  const where =
    destination.id === null ? "Unfiled" : `“${shorten(destination.label)}”`;
  return `Moved ${what} to ${where}.`;
}

/**
 * Moves one or more prompts to a folder, or to Unfiled. The folder they're
 * already in can't be chosen. See FolderPickerDialog for how picking works.
 */
export function MoveToFolderDialog({
  open,
  onOpenChange,
  prompts,
  folders,
  onMoved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  prompts: MovablePrompt[];
  /** The user's folders with their paths, in tree order. */
  folders: FolderOption[];
  /** Called once the prompts have moved, inside a transition. */
  onMoved?: (folderId: string | null) => void;
}) {
  const router = useRouter();
  // Where the prompts are now, if they're all in the same place.
  const first = prompts[0];
  const current =
    first && prompts.every((prompt) => prompt.folderId === first.folderId)
      ? first.folderId
      : undefined;

  async function move(destination: Destination): Promise<string | null> {
    try {
      const result = await movePromptsAction({
        ids: prompts.map((prompt) => prompt.id),
        folderId: destination.id,
      });
      if (result.ok) {
        toast.success(movedMessage(prompts, result.data, destination), {
          action: {
            label: "Open",
            onClick: () =>
              router.push(
                destination.id ? `/folders/${destination.id}` : "/unfiled",
              ),
          },
        });
        return null;
      }
      if (result.error === "not_found") {
        return prompts.length === 1
          ? "This prompt no longer exists. It may have been deleted."
          : "These prompts no longer exist. They may have been deleted.";
      }
      return (
        Object.values(result.fieldErrors).flat()[0] ?? "Couldn't move them."
      );
    } catch {
      return `Couldn't move ${prompts.length === 1 ? "the prompt" : "the prompts"}. ${OFFLINE}`;
    }
  }

  return (
    <FolderPickerDialog
      open={open}
      onOpenChange={onOpenChange}
      title={
        prompts.length === 1 && first
          ? `Move “${shorten(first.title)}” to…`
          : `Move ${pluralize(prompts.length, "prompt")} to…`
      }
      description="Choose a folder, or Unfiled for no folder."
      root={{ label: "Unfiled", hint: "Not in any folder" }}
      folders={folders}
      current={current}
      onChoose={move}
      onChosen={onMoved}
    />
  );
}
