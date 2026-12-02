"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";

import {
  type Destination,
  FolderPickerDialog,
} from "@/components/folders/folder-picker-dialog";
import { pluralize, shorten } from "@/lib/format";
import { unfiledPath } from "@/lib/library/paths";
import { shareNotice } from "@/lib/library/share-notice";
import type { LibraryChoice } from "@/lib/library/types";
import {
  movePromptsAction,
  movePromptsToLibraryAction,
} from "@/lib/prompts/actions";

const OFFLINE = "Check your connection and try again.";

/** A prompt to move, with where it is now. */
export type MovablePrompt = {
  id: string;
  title: string;
  /** Its workspace, or null for the user's own library. */
  workspaceId: string | null;
  /** Its folder, or null for none. */
  folderId: string | null;
};

/**
 * Where a destination is, for messages: “Work / Emails”, or Unfiled, with the
 * workspace it's in if there's one: Unfiled in Design team.
 */
export function placeName(
  destination: Destination,
  workspace?: string,
): string {
  const place =
    destination.folderId === null
      ? "Unfiled"
      : `“${shorten(destination.label)}”`;
  return workspace ? `${place} in ${workspace}` : place;
}

/**
 * "Moved “Follow-up email” to “Work / Emails”." `workspace` is the name of
 * the workspace they moved to, if it's one.
 */
export function movedMessage(
  prompts: Pick<MovablePrompt, "title">[],
  count: number,
  destination: Destination,
  workspace?: string,
): string {
  const what =
    prompts.length === 1 && prompts[0]
      ? `“${shorten(prompts[0].title)}”`
      : pluralize(count, "prompt");
  return `Moved ${what} to ${placeName(destination, workspace)}.`;
}

/** The page for a destination: its folder's, or its library's unfiled prompts. */
export function destinationHref(destination: Destination): string {
  return destination.folderId
    ? `/folders/${destination.folderId}`
    : unfiledPath(destination.workspaceId);
}

/**
 * Moves one or more prompts to a folder, or to no folder, in the user's own
 * library or in one of their workspaces. Moving them to another library asks
 * first, saying who will see them there. Where they already are can't be
 * chosen. See FolderPickerDialog for how picking works.
 */
export function MoveToFolderDialog({
  open,
  onOpenChange,
  prompts,
  libraries,
  onMoved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  prompts: MovablePrompt[];
  /** Where they can go: the user's own library, then their workspaces. */
  libraries: LibraryChoice[];
  /** Called once the prompts have moved, inside a transition. */
  onMoved?: (destination: Destination) => void;
}) {
  const router = useRouter();
  // Where the prompts are now, if they're all in the same place.
  const first = prompts[0];
  const current =
    first &&
    prompts.every(
      (prompt) =>
        prompt.workspaceId === first.workspaceId &&
        prompt.folderId === first.folderId,
    )
      ? { workspaceId: first.workspaceId, folderId: first.folderId }
      : undefined;
  const grouped = libraries.length > 1;
  const what = prompts.length === 1 ? "it" : "them";

  async function move(destination: Destination): Promise<string | null> {
    const ids = prompts.map((prompt) => prompt.id);
    const elsewhere = prompts.some(
      (prompt) => prompt.workspaceId !== destination.workspaceId,
    );
    try {
      const result = elsewhere
        ? await movePromptsToLibraryAction({
            ids,
            workspaceId: destination.workspaceId,
            folderId: destination.folderId,
          })
        : await movePromptsAction({ ids, folderId: destination.folderId });
      if (result.ok) {
        const workspace =
          destination.workspaceId === null
            ? undefined
            : libraries.find(
                (choice) => choice.workspaceId === destination.workspaceId,
              )?.name;
        toast.success(
          movedMessage(prompts, result.data, destination, workspace),
          {
            action: {
              label: "Open",
              onClick: () => router.push(destinationHref(destination)),
            },
          },
        );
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
      description={
        grouped
          ? `Choose a folder, or Unfiled for no folder. Moving ${what} to a workspace shares ${what} with everyone in it.`
          : "Choose a folder, or Unfiled for no folder."
      }
      libraries={libraries}
      root={() => ({ label: "Unfiled", hint: "Not in any folder" })}
      current={current}
      confirm={(destination, library) =>
        shareNotice(
          library,
          prompts.map((prompt) => prompt.workspaceId),
          libraries,
          what,
        )
      }
      onChoose={move}
      onChosen={onMoved}
    />
  );
}
