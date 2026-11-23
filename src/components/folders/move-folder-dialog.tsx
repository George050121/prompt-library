"use client";

import { toast } from "sonner";

import type { FolderOption } from "@/lib/folder-tree";
import { moveFolderAction } from "@/lib/folders/actions";
import { shorten } from "@/lib/format";

import { type Destination, FolderPickerDialog } from "./folder-picker-dialog";

const OFFLINE = "Check your connection and try again.";

/**
 * Moves a folder into another folder, or to the top level: the keyboard way
 * to do what dragging a folder onto another does. The folder itself and its
 * subfolders aren't offered, and neither is where it already is.
 */
export function MoveFolderDialog({
  open,
  onOpenChange,
  folder,
  folders,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  folder: { id: string; name: string; parentId: string | null } | null;
  /** Every folder it can go into, with their paths. */
  folders: FolderOption[];
}) {
  if (!folder) return null;
  const name = shorten(folder.name);

  async function move(destination: Destination): Promise<string | null> {
    if (!folder) return null;
    try {
      const result = await moveFolderAction(folder.id, {
        parentId: destination.id,
      });
      if (result.ok) {
        toast.success(
          destination.id === null
            ? `Moved “${name}” to the top level.`
            : `Moved “${name}” into “${shorten(destination.label)}”.`,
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
      description="Choose a folder to put it in, or the top level."
      root={{ label: "Top level", hint: "Not in another folder" }}
      folders={folders}
      current={folder.parentId}
      onChoose={move}
    />
  );
}
