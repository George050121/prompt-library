"use client";

import { createContext, use } from "react";

import type { DragItem, DropPosition, DropTarget } from "@/lib/dnd";

// What drag sources and drop targets share with the drag-and-drop provider
// (LibraryDnd). Kept apart from it so they don't load its server actions.

/** Where the dragged item would land right now. */
export type DropHint = { key: string; position: DropPosition };

export const DragState = createContext<{
  item: DragItem | null;
  hint: DropHint | null;
}>({ item: null, hint: null });

/** What's being dragged and where it would land, for showing drop targets. */
export function useDragState() {
  return use(DragState);
}

// Data attached to draggables and droppables.
export const dragData = (item: DragItem) => ({ item });
export const dropData = (target: DropTarget) => ({ target });
