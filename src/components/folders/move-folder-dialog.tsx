"use client";

import { toast } from "sonner";

import { shorten } from "@/lib/format";
import {
  moveFolderAction,
  moveFolderToLibraryAction,
} from "@/lib/folders/actions";
import { shareNotice } from "@/lib/library/share-notice";
import type { LibraryChoice } from "@/lib/library/types";

import { type Destination, FolderPickerDialog } from "./folder-picker-dialog";

const OFFLINE = "Check your connection and try again.";

/** A folder to move, with where it is now. */
export type MovableFolder = {
  id: string;
  name: string;
  /** Its workspace, or null for the user's own library. */
  workspaceId: string | null;
  parentId: string | null;
  /** It and every folder inside it, which it can't go into. */
  ids: string[];
};

/**
 * Moves a folder into another folder, or to the top level, in the user's own
 * library or in one of their workspaces: the keyboard way to do what
 * dragging a folder onto another does. Its subfolders and their prompts go
 * with it. Moving it to another library asks first, saying who will see it
 * there. The folder itself and its subfolders aren't offered, and neither is
 * where it already is.
 */
export function MoveFolderDialog({
  open,
  onOpenChange,
  folder,
  libraries,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  folder: MovableFolder | null;
  /** Where it can go: the user's own library, then their workspaces. */
  libraries: LibraryChoice[];
}) {
  if (!folder) return null;
  const name = shorten(folder.name);

  async function move(destination: Destination): Promise<string | null> {
    if (!folder) return null;
    const workspace =
      destination.workspaceId === null
        ? undefined
        : libraries.find(
            (library) => library.workspaceId === destination.workspaceId,
          )?.name;
    try {
      const result =
        destination.workspaceId === folder.workspaceId
          ? await moveFolderAction(folder.id, {
              parentId: destination.folderId,
            })
          : await moveFolderToLibraryAction(folder.id, {
              workspaceId: destination.workspaceId,
              parentId: destination.folderId,
            });
      if (result.ok) {
        const place =
          destination.folderId === null
            ? "the top level"
            : `“${shorten(destination.label)}”`;
        const into = destination.folderId === null ? "to" : "into";
        toast.success(
          `Moved “${name}” ${into} ${place}${workspace ? ` in ${workspace}` : ""}.`,
        );
        return null;
      }
      if (result.error === "not_found") {
        return "This folder no longer exists. It may have been deleted.";
      }
      return (
        Object.values(result.fieldErrors).flat()[0] ??
        "Couldn't move the folder."
      );
    } catch {
      return `Couldn't move the folder. ${OFFLINE}`;
    }
  }

  return (
    <FolderPickerDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Move “${name}” to…`}
      description={
        libraries.length > 1
          ? "Choose a folder to put it in, or the top level. Moving it to a workspace shares it, with everything in it, with everyone there."
          : "Choose a folder to put it in, or the top level."
      }
      libraries={libraries}
      root={() => ({ label: "Top level", hint: "Not in another folder" })}
      current={{ workspaceId: folder.workspaceId, folderId: folder.parentId }}
      excluded={new Set(folder.ids)}
      confirm={(_, library) =>
        shareNotice(
          library,
          [folder.workspaceId],
          libraries,
          "the folder and everything in it",
        )
      }
      onChoose={move}
    />
  );
}
