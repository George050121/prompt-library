// What can be dragged in the library, where it can go, and what a drop does.
// Plain functions with no React, shared by the drag-and-drop provider and tests.

/** Something being dragged. */
export type DragItem =
  | {
      kind: "prompts";
      /** The prompt being dragged, or every selected prompt with it. */
      ids: string[];
      /** One prompt's title, for the label that follows the pointer. */
      title: string;
      /** The folder each prompt is in now (null for none). */
      folderIds: (string | null)[];
      /** Called once the prompts have moved, to clear a selection. */
      onMoved?: () => void;
    }
  | {
      kind: "folder";
      id: string;
      name: string;
      parentId: string | null;
      /** Its place among its siblings, from 0. */
      index: number;
    };

/** A place in the sidebar something can be dropped. */
export type DropTarget =
  | {
      kind: "folder";
      folderId: string;
      name: string;
      parentId: string | null;
      /** Its place among its siblings, from 0. */
      index: number;
      /** Its parents, top level first. */
      ancestorIds: string[];
    }
  | { kind: "unfiled" };

/** Where in a folder's row a folder is dropped: above it, into it, or below it. */
export type DropPosition = "before" | "inside" | "after";

/** The part of a row's height at each edge that means "above" or "below". */
const EDGE = 0.25;

/**
 * Where a drop would go, or null if it can't go there: prompts already in
 * that folder, a folder dropped on or into itself, or a folder on Unfiled.
 * Prompts always go into a folder; a folder goes above, into or below the row
 * the pointer is over, depending on how far down the row it is.
 */
export function dropPosition(
  item: DragItem,
  target: DropTarget,
  pointerY: number,
  rect: { top: number; height: number },
): DropPosition | null {
  if (item.kind === "prompts") {
    const folderId = target.kind === "folder" ? target.folderId : null;
    return item.folderIds.every((id) => id === folderId) ? null : "inside";
  }
  if (target.kind === "unfiled") return null;
  if (target.folderId === item.id || target.ancestorIds.includes(item.id)) {
    return null;
  }
  const offset = (pointerY - rect.top) / rect.height;
  if (offset < EDGE) return "before";
  if (offset > 1 - EDGE) return "after";
  // Already in that folder, where it would stay.
  return target.folderId === item.parentId ? null : "inside";
}

/**
 * The parent and position to move a dragged folder to, for moveFolderAction.
 * Into a folder puts it last. Above or below a folder puts it next to that
 * folder, counting positions without the dragged folder, as the server does.
 */
export function folderDestination(
  item: Extract<DragItem, { kind: "folder" }>,
  target: Extract<DropTarget, { kind: "folder" }>,
  position: DropPosition,
): { parentId: string | null; position?: number } {
  if (position === "inside") return { parentId: target.folderId };
  let index = target.index + (position === "after" ? 1 : 0);
  if (item.parentId === target.parentId && item.index < target.index) index--;
  return { parentId: target.parentId, position: index };
}
