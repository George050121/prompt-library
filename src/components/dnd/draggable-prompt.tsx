"use client";

import { useDraggable } from "@dnd-kit/core";

import type { DragItem } from "@/lib/dnd";
import { cn } from "@/lib/utils";

import { dragData } from "./drag-state";

/**
 * Makes a prompt's card or row draggable onto a sidebar folder. Clicks and
 * the controls inside still work: a drag only starts after the pointer moves,
 * or after a press on touch screens.
 */
export function DraggablePrompt({
  id,
  item,
  className,
  children,
}: {
  /** Unique among draggables: the prompt's ID. */
  id: string;
  item: Extract<DragItem, { kind: "prompts" }>;
  className?: string;
  children: React.ReactNode;
}) {
  const { setNodeRef, listeners, isDragging } = useDraggable({
    id: `prompt:${id}`,
    data: dragData(item),
  });
  return (
    <div
      ref={setNodeRef}
      {...listeners}
      data-dragging={isDragging || undefined}
      // No long-press link menu on iOS, which would cover a touch drag.
      className={cn(
        "[-webkit-touch-callout:none] data-dragging:opacity-50",
        className,
      )}
    >
      {children}
    </div>
  );
}
