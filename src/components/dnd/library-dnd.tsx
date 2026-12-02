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
import { ConfirmDialog } from "@/components/workspaces/confirm-dialog";
import {
  crossesLibraries,
  type DragItem,
  dropPlace,
  dropPosition,
  type DropPosition,
  type DropTarget,
  folderDestination,
  sourceLibraries,
} from "@/lib/dnd";
import {
  moveFolderAction,
  moveFolderToLibraryAction,
} from "@/lib/folders/actions";
import { pluralize, shorten } from "@/lib/format";
import { type ShareNotice, shareNotice } from "@/lib/library/share-notice";
import type { LibraryChoice } from "@/lib/library/types";
import {
  movePromptsAction,
  movePromptsToLibraryAction,
} from "@/lib/prompts/actions";

import { DragState, type DropHint } from "./drag-state";

/** A drop: what was dropped where, and the libraries the target knows of. */
type Drop = {
  dragged: DragItem;
  target: DropTarget;
  position: DropPosition;
  libraries: LibraryChoice[];
};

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
 * Folders and workspaces from every library are in the sidebar; a drop that
 * moves something to another library asks first, saying who will see it.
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
  // A drop to another library, waiting to be confirmed.
  const [asking, setAsking] = useState<{
    drop: Drop;
    notice: ShareNotice;
  } | null>(null);
  const [askOpen, setAskOpen] = useState(false);

  /** Where the dragged item would land, from the pointer's position. */
  function locate({ active, over, activatorEvent, delta }: DragMoveEvent) {
    const dragged = active.data.current?.item as DragItem | undefined;
    const target = over?.data.current?.target as DropTarget | undefined;
    const libraries =
      (over?.data.current?.libraries as LibraryChoice[] | undefined) ?? [];
    if (!dragged || !target || !over) return null;
    const start = getEventCoordinates(activatorEvent);
    const pointerY = start
      ? start.y + delta.y
      : over.rect.top + over.rect.height / 2;
    const position = dropPosition(dragged, target, pointerY, over.rect);
    return position
      ? { key: String(over.id), position, target, dragged, libraries }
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
    if (!found) return;
    const notice = noticeFor(found);
    if (notice) {
      setAsking({ drop: found, notice });
      setAskOpen(true);
      return;
    }
    void drop(found).then((error) => {
      if (error) toast.error(error);
    });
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
      {asking ? (
        <ConfirmDialog
          open={askOpen}
          onOpenChange={setAskOpen}
          title={asking.notice.title}
          description={asking.notice.description}
          confirmLabel={asking.notice.action}
          pendingLabel="Moving…"
          variant="default"
          onConfirm={() => drop(asking.drop)}
        />
      ) : null}
    </DndContext>
  );
}

/** The workspace's name, for messages, or undefined for the user's own library. */
function workspaceName({ target, libraries }: Drop): string | undefined {
  if (target.workspaceId === null) return undefined;
  if (target.kind === "workspace") return target.name;
  return libraries.find((library) => library.workspaceId === target.workspaceId)
    ?.name;
}

/**
 * What to ask before a drop that moves something to another library, or
 * null for a drop within one.
 */
function noticeFor(drop: Drop): ShareNotice | null {
  const { dragged, target, libraries } = drop;
  if (!crossesLibraries(dragged, target)) return null;
  const to = libraries.find(
    (library) => library.workspaceId === target.workspaceId,
  ) ?? {
    // Not one the target knows of: still ask, without naming anyone.
    workspaceId: target.workspaceId,
    name: workspaceName(drop) ?? "the workspace",
    memberCount: 2,
    otherMembers: [],
    folders: [],
  };
  const what =
    dragged.kind === "folder"
      ? "the folder and everything in it"
      : dragged.ids.length === 1
        ? "it"
        : "them";
  return shareNotice(to, sourceLibraries(dragged), libraries, what);
}

/**
 * Moves what was dropped and says so. Resolves to why it didn't work, or
 * null once it's done.
 */
async function drop(found: Drop): Promise<string | null> {
  const { dragged: item, target, position } = found;
  const place = dropPlace(target);
  const elsewhere = crossesLibraries(item, target);
  const workspace = workspaceName(found);
  try {
    if (item.kind === "prompts") {
      const result = elsewhere
        ? await movePromptsToLibraryAction({ ids: item.ids, ...place })
        : await movePromptsAction({ ids: item.ids, folderId: place.folderId });
      if (!result.ok) {
        return result.error === "not_found"
          ? "These prompts no longer exist. They may have been deleted."
          : (Object.values(result.fieldErrors).flat()[0] ??
              "Couldn't move them.");
      }
      toast.success(
        movedMessage(
          item.ids.map(() => ({ title: item.title })),
          result.data,
          {
            ...place,
            label: target.kind === "folder" ? target.name : "Unfiled",
          },
          workspace,
        ),
      );
      item.onMoved?.();
      return null;
    }
    if (target.kind === "unfiled") return null;
    const result = elsewhere
      ? await moveFolderToLibraryAction(item.id, {
          workspaceId: place.workspaceId,
          parentId: place.folderId,
        })
      : await moveFolderAction(
          item.id,
          target.kind === "folder"
            ? folderDestination(item, target, position)
            : { parentId: null },
        );
    if (!result.ok) {
      return result.error === "not_found"
        ? "This folder no longer exists. It may have been deleted."
        : (Object.values(result.fieldErrors).flat()[0] ??
            "Couldn't move the folder.");
    }
    // Into another folder or library, say so, as "Move to…" does. Dropped
    // above or below a row, the folder's new place in the sidebar shows it
    // worked.
    if (position === "inside") {
      const into =
        target.kind === "folder"
          ? `into “${shorten(target.name)}”`
          : "to the top level";
      const where = workspace ? ` in ${workspace}` : "";
      toast.success(`Moved “${shorten(item.name)}” ${into}${where}.`);
    }
    return null;
  } catch {
    return `Couldn't move ${item.kind === "folder" ? "it" : "them"}. ${OFFLINE}`;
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
