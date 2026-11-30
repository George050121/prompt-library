"use client";

import {
  DndContext,
  type DragEndEvent,
  type DragMoveEvent,
  DragOverlay,
  type DragStartEvent,
  type Modifier,
  MouseSensor,
  pointerWithin,
  TouchSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { getEventCoordinates } from "@dnd-kit/utilities";
import { FileText, Folder } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { movedMessage } from "@/components/prompts/move-to-folder-dialog";
import {
  type DragItem,
  dropPosition,
  type DropPosition,
  type DropTarget,
  folderDestination,
} from "@/lib/dnd";
import { moveFolderAction } from "@/lib/folders/actions";
import { pluralize, shorten } from "@/lib/format";
import { movePromptsAction } from "@/lib/prompts/actions";

import { DragState, type DropHint } from "./drag-state";

const OFFLINE = "Check your connection and try again.";

// The label that follows the pointer sits just below and right of it, rather
// than where the dragged card or row was.
const besidePointer: Modifier = ({
  activatorEvent,
  activeNodeRect,
  transform,
}) => {
  const start = activatorEvent && getEventCoordinates(activatorEvent);
  if (!start || !activeNodeRect) return transform;
  return {
    ...transform,
    x: transform.x + start.x - activeNodeRect.left + 12,
    y: transform.y + start.y - activeNodeRect.top + 12,
  };
};

// A drop ends with the pointer released over the page, which the browser
// turns into a click. Swallow that one click, so dropping a card back on
// itself doesn't open it.
function ignoreNextClick() {
  const stop = (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
  };
  window.addEventListener("click", stop, { capture: true, once: true });
  setTimeout(() => window.removeEventListener("click", stop, true), 100);
}

/**
 * Drag and drop for the library: prompts onto sidebar folders (and Unfiled)
 * to move them, and sidebar folders onto each other to reorder or nest them.
 * A mouse drag starts after moving a few pixels, so clicks still work, and a
 * touch drag after a short press, so the page still scrolls. The keyboard
 * alternative is "Move to…" in each menu.
 */
export function LibraryDnd({ children }: { children: React.ReactNode }) {
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 250, tolerance: 8 },
    }),
  );
  const [item, setItem] = useState<DragItem | null>(null);
  const [hint, setHint] = useState<DropHint | null>(null);
  const hintRef = useRef<DropHint | null>(null);

  /** Where the dragged item would land, from the pointer's position. */
  function locate({ active, over, activatorEvent, delta }: DragMoveEvent) {
    const dragged = active.data.current?.item as DragItem | undefined;
    const target = over?.data.current?.target as DropTarget | undefined;
    if (!dragged || !target || !over) return null;
    const start = getEventCoordinates(activatorEvent);
    const pointerY = start
      ? start.y + delta.y
      : over.rect.top + over.rect.height / 2;
    const position = dropPosition(dragged, target, pointerY, over.rect);
    return position
      ? { key: String(over.id), position, target, dragged }
      : null;
  }

  function showHint(next: DropHint | null) {
    const current = hintRef.current;
    if (current?.key === next?.key && current?.position === next?.position) {
      return;
    }
    hintRef.current = next;
    setHint(next);
  }

  function reset() {
    setItem(null);
    showHint(null);
    document.body.style.userSelect = "";
  }

  function onDragStart({ active }: DragStartEvent) {
    setItem((active.data.current?.item as DragItem | undefined) ?? null);
    // Don't select text while dragging across the page.
    document.body.style.userSelect = "none";
  }

  function onDragMove(event: DragMoveEvent) {
    const found = locate(event);
    showHint(found ? { key: found.key, position: found.position } : null);
  }

  function onDragEnd(event: DragEndEvent) {
    const found = locate(event);
    reset();
    ignoreNextClick();
    if (found) void drop(found.dragged, found.target, found.position);
  }

  return (
    <DndContext
      id="library-dnd"
      sensors={sensors}
      collisionDetection={pointerWithin}
      onDragStart={onDragStart}
      onDragMove={onDragMove}
      onDragOver={onDragMove}
      onDragEnd={onDragEnd}
      onDragCancel={reset}
    >
      <DragState value={{ item, hint }}>{children}</DragState>
      <DragOverlay dropAnimation={null} modifiers={[besidePointer]}>
        {item ? <DragLabel item={item} /> : null}
      </DragOverlay>
    </DndContext>
  );
}

/** Moves what was dropped, and says so if it didn't work. */
async function drop(
  item: DragItem,
  target: DropTarget,
  position: DropPosition,
) {
  try {
    if (item.kind === "prompts") {
      const folderId = target.kind === "folder" ? target.folderId : null;
      const result = await movePromptsAction({ ids: item.ids, folderId });
      if (!result.ok) {
        toast.error(
          result.error === "not_found"
            ? "These prompts no longer exist. They may have been deleted."
            : (Object.values(result.fieldErrors).flat()[0] ??
                "Couldn't move them."),
        );
        return;
      }
      toast.success(
        movedMessage(
          item.ids.map((id, index) => ({
            id,
            title: index === 0 ? item.title : "",
            folderId: null,
          })),
          result.data,
          target.kind === "folder"
            ? { id: target.folderId, label: target.name }
            : { id: null, label: "Unfiled" },
        ),
      );
      item.onMoved?.();
      return;
    }
    if (target.kind !== "folder") return;
    const result = await moveFolderAction(
      item.id,
      folderDestination(item, target, position),
    );
    if (!result.ok) {
      toast.error(
        result.error === "not_found"
          ? "This folder no longer exists. It may have been deleted."
          : (Object.values(result.fieldErrors).flat()[0] ??
              "Couldn't move the folder."),
      );
      return;
    }
    // Into another folder, say so, as "Move to…" does. Dropped above or below
    // a row, the folder's new place in the sidebar shows it worked.
    if (position === "inside") {
      toast.success(
        `Moved “${shorten(item.name)}” into “${shorten(target.name)}”.`,
      );
    }
  } catch {
    toast.error(
      `Couldn't move ${item.kind === "folder" ? "it" : "them"}. ${OFFLINE}`,
    );
  }
}

/** The label that follows the pointer while dragging. */
function DragLabel({ item }: { item: DragItem }) {
  const Icon = item.kind === "folder" ? Folder : FileText;
  const label =
    item.kind === "folder"
      ? item.name
      : item.ids.length === 1
        ? item.title
        : pluralize(item.ids.length, "prompt");
  return (
    <div className="pointer-events-none inline-flex max-w-64 items-center gap-2 rounded-lg border bg-background px-3 py-1.5 text-sm font-medium shadow-lg">
      <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      <span className="truncate">{shorten(label, 40)}</span>
    </div>
  );
}
