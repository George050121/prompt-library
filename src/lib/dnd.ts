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
      /** The workspace each prompt is in now (null for the user's own library). */
      workspaceIds: (string | null)[];
      /** Called once the prompts have moved, to clear a selection. */
      onMoved?: () => void;
    }
  | {
      kind: "folder";
      id: string;
      name: string;
      /** Its workspace, or null for the user's own library. */
      workspaceId: string | null;
      parentId: string | null;
      /** Its place among its siblings, from 0. */
      index: number;
    };

/**
 * A place in the sidebar something can be dropped. Each is in a library:
 * a workspace, or the user's own (`workspaceId` null).
 */
export type DropTarget =
  | {
      kind: "folder";
      folderId: string;
      name: string;
      workspaceId: string | null;
      parentId: string | null;
      /** Its place among its siblings, from 0. */
      index: number;
      /** Its parents, top level first. */
      ancestorIds: string[];
    }
  /** A library's prompts in no folder. */
  | { kind: "unfiled"; workspaceId: string | null }
  /** A workspace's row: prompts go to its Unfiled, a folder to its top level. */
  | { kind: "workspace"; workspaceId: string; name: string };

/** Where in a folder's row a folder is dropped: above it, into it, or below it. */
export type DropPosition = "before" | "inside" | "after";

/** The part of a row's height at each edge that means "above" or "below". */
const EDGE = 0.25;

/** The library and folder a drop on `target` puts things in. */
export function dropPlace(target: DropTarget): {
  workspaceId: string | null;
  folderId: string | null;
} {
  return {
    workspaceId: target.workspaceId,
    folderId: target.kind === "folder" ? target.folderId : null,
  };
}

/** The libraries `item` is in now (workspace IDs, null for the user's own). */
export function sourceLibraries(item: DragItem): (string | null)[] {
  return item.kind === "prompts" ? item.workspaceIds : [item.workspaceId];
}

/** Whether dropping `item` on `target` moves something to another library. */
export function crossesLibraries(item: DragItem, target: DropTarget): boolean {
  return sourceLibraries(item).some((id) => id !== target.workspaceId);
}

/**
 * Where a drop would go, or null if it can't go there: prompts already in
 * that place, a folder dropped on or into itself, a folder on Unfiled, or a
 * folder on its own workspace's row when it's at the top level already.
 * Prompts always go into a folder; a folder goes above, into or below the row
 * the pointer is over, depending on how far down the row it is. From another
 * library, a folder only goes into a folder, since it's asked about first.
 */
export function dropPosition(
  item: DragItem,
  target: DropTarget,
  pointerY: number,
  rect: { top: number; height: number },
): DropPosition | null {
  const place = dropPlace(target);
  if (item.kind === "prompts") {
    const there = item.ids.every(
      (_, index) =>
        item.folderIds[index] === place.folderId &&
        item.workspaceIds[index] === place.workspaceId,
    );
    return there ? null : "inside";
  }
  if (target.kind === "unfiled") return null;
  const elsewhere = item.workspaceId !== target.workspaceId;
  if (target.kind === "workspace") {
    return elsewhere || item.parentId !== null ? "inside" : null;
  }
  if (target.folderId === item.id || target.ancestorIds.includes(item.id)) {
    return null;
  }
  if (elsewhere) return "inside";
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
