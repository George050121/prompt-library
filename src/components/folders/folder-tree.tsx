"use client";

import { useDraggable, useDroppable } from "@dnd-kit/core";
import {
  ArrowDown,
  ArrowUp,
  ChevronRight,
  Folder,
  FolderInput,
  FolderOpen,
  FolderPlus,
  Inbox,
  MoreHorizontal,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  createContext,
  startTransition,
  use,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { toast } from "sonner";

import { SidebarPromptCount } from "@/components/app-shell/sidebar-count";
import { dragData, dropData, useDragState } from "@/components/dnd/drag-state";
import { InlineNameInput } from "@/components/inline-name-input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  SidebarGroup,
  SidebarGroupAction,
  SidebarGroupContent,
  SidebarGroupLabel,
  useSidebar,
} from "@/components/ui/sidebar";
import { type FolderNode, treeIds } from "@/lib/folder-tree";
import {
  createFolderAction,
  moveFolderAction,
  renameFolderAction,
} from "@/lib/folders/actions";
import {
  readOpenFolders,
  replaceOpenFolders,
  saveOpenFolders,
} from "@/lib/folders/open-folders";
import { FOLDER_LIMITS, type FolderDeleteOption } from "@/lib/folders/schemas";
import { shorten } from "@/lib/format";
import { libraryPath, unfiledPath } from "@/lib/library/paths";
import type { LibraryChoice } from "@/lib/library/types";
import type { ActionFailure } from "@/lib/prompts/actions";
import { cn } from "@/lib/utils";

import { DeleteFolderDialog } from "./delete-folder-dialog";
import { MoveFolderDialog } from "./move-folder-dialog";

const OFFLINE = "Check your connection and try again.";

// A row in the tree. While something is dragged over it, `data-drop` says where
// it would land: a ring for into the folder, a line above or below for next
// to it.
export const rowClass =
  "flex min-h-8 items-center gap-0.5 rounded-md pr-1 text-sm text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground data-active:bg-sidebar-accent data-active:font-medium data-active:text-sidebar-accent-foreground data-[drop=inside]:bg-sidebar-accent data-[drop=inside]:ring-2 data-[drop=inside]:ring-sidebar-ring before:pointer-events-none before:absolute before:inset-x-1 before:hidden before:h-0.5 before:rounded-full before:bg-sidebar-ring data-[drop=after]:before:-bottom-px data-[drop=after]:before:block data-[drop=before]:before:-top-px data-[drop=before]:before:block";

/** Left padding for a row in the tree, by depth (1 at the top level). */
export function folderIndent(depth: number) {
  return { paddingLeft: `${0.25 + (depth - 1) * 0.75}rem` };
}

/** A row in the tree for a new folder's name, under its parent's subfolders. */
function NewFolderRow({
  depth,
  label,
  onSubmit,
  onCancel,
}: {
  depth: number;
  label: string;
  onSubmit: (name: string) => Promise<string | null>;
  onCancel: () => void;
}) {
  return (
    <li className="flex items-start gap-0.5 pr-1" style={folderIndent(depth)}>
      <span className="mt-1.5 size-5 shrink-0" aria-hidden />
      <InlineNameInput
        label={label}
        maxLength={FOLDER_LIMITS.name}
        onSubmit={onSubmit}
        onCancel={onCancel}
      />
    </li>
  );
}

function failureMessage(failure: ActionFailure, task: string): string {
  if (failure.error === "not_found") {
    return "This folder no longer exists. It may have been deleted.";
  }
  return Object.values(failure.fieldErrors).flat()[0] ?? `Couldn't ${task} it.`;
}

/** The folder whose page is open, from a path such as /folders/abc. */
function folderIdFrom(pathname: string | null): string | null {
  const match = pathname?.match(/^\/folders\/([^/]+)/);
  return match?.[1] ? decodeURIComponent(match[1]) : null;
}

/** A text box in a tree: for a new folder's name, or a folder's new name. */
export type FolderEditing =
  | { kind: "create"; parentId: string | null }
  | { kind: "rename"; id: string }
  | null;

type TreeContextValue = {
  /** The tree's library: a workspace, or null for the user's own. */
  workspaceId: string | null;
  /** Every library, for Move to… and for drops from other libraries. */
  libraries: LibraryChoice[];
  /** How much deeper than 1 the top-level folders are drawn. */
  indent: number;
  open: Set<string>;
  activeId: string | null;
  editing: FolderEditing;
  toggle: (id: string) => void;
  startCreate: (parentId: string | null) => void;
  startRename: (id: string) => void;
  stopEditing: () => void;
  create: (parentId: string | null, name: string) => Promise<string | null>;
  rename: (id: string, name: string) => Promise<string | null>;
  startDelete: (folder: FolderNode) => void;
  /** Opens "Move to…" for a folder. */
  startMove: (folder: FolderNode, parentId: string | null) => void;
  /** Opens a folder, for hovering over it while dragging. */
  expand: (id: string) => void;
  /** Moves a folder to a place among its parent's folders: Move up and down. */
  reorder: (
    folderId: string,
    parentId: string | null,
    position: number,
  ) => void;
  closeMobileSidebar: () => void;
};

const TreeContext = createContext<TreeContextValue | null>(null);

function useTree() {
  const tree = use(TreeContext);
  if (!tree) throw new Error("useTree must be used inside a FolderTree.");
  return tree;
}

/**
 * The signed-in user's own folders in the sidebar: a tree that opens and
 * closes, with a prompt count next to each folder and the open folder
 * highlighted. "New folder" above the tree adds one; see LibraryFolders for
 * the rest. Each workspace's folders are under it in the Workspaces section.
 */
export function FolderTree({
  tree,
  initialOpen,
  unfiledCount,
  libraries,
}: {
  tree: FolderNode[];
  /** The folders that were open last time, from the cookie. */
  initialOpen: string[];
  /** Prompts in no folder. */
  unfiledCount: number;
  /** Every library, for Move to…: the user's own first, then workspaces. */
  libraries: LibraryChoice[];
}) {
  const pathname = usePathname();
  const [editing, setEditing] = useState<FolderEditing>(null);
  const creatingAtTop = editing?.kind === "create" && editing.parentId === null;

  return (
    // Hidden when the sidebar is collapsed to icons, like the other sections.
    <SidebarGroup className="group-data-[collapsible=icon]:hidden">
      <SidebarGroupLabel>Folders</SidebarGroupLabel>
      <SidebarGroupAction
        title="New folder"
        onClick={() => setEditing({ kind: "create", parentId: null })}
      >
        <Plus />
        <span className="sr-only">New folder</span>
      </SidebarGroupAction>
      <SidebarGroupContent>
        {tree.length === 0 && !creatingAtTop ? (
          <p className="px-2 py-1 text-xs text-sidebar-foreground/60">
            No folders yet
          </p>
        ) : (
          <nav aria-label="Folders">
            <LibraryFolders
              workspaceId={null}
              tree={tree}
              initialOpen={initialOpen}
              unfiledCount={unfiledCount}
              unfiledActive={pathname === "/unfiled"}
              libraries={libraries}
              editing={editing}
              onEditingChange={setEditing}
            />
          </nav>
        )}
      </SidebarGroupContent>
    </SidebarGroup>
  );
}

/**
 * One library's folders: a tree that opens and closes, with a prompt count
 * next to each folder and the open folder highlighted. Folders are created,
 * renamed, moved and deleted from here: a "…" menu on each folder, which
 * right-clicking opens too. Below the folders, "Unfiled" lists the
 * library's prompts that aren't in any of them. Which text box is open is
 * up to the caller, which has the "New folder" button.
 */
export function LibraryFolders({
  workspaceId,
  tree,
  initialOpen,
  unfiledCount,
  unfiledActive,
  libraries,
  editing,
  onEditingChange: setEditing,
  depth = 1,
  ...list
}: {
  /** The library: a workspace, or null for the user's own. */
  workspaceId: string | null;
  tree: FolderNode[];
  /** The folders that were open last time, from the cookie. */
  initialOpen: string[];
  /** The library's prompts in no folder. */
  unfiledCount: number;
  /** Whether the page open is the library's unfiled prompts. */
  unfiledActive: boolean;
  /** Every library, for Move to…: the user's own first, then workspaces. */
  libraries: LibraryChoice[];
  editing: FolderEditing;
  onEditingChange: (editing: FolderEditing) => void;
  /** How deep the top-level folders are, for their indent. */
  depth?: number;
  /** For the list: its ID and label, and whether it's hidden. */
  id?: string;
  hidden?: boolean;
  "aria-label"?: string;
}) {
  const router = useRouter();
  const { setOpenMobile } = useSidebar();
  const pathname = usePathname();
  const activeId = folderIdFrom(pathname);

  // Each folder by ID, with its parent.
  const index = useMemo(() => {
    const folders = new Map<
      string,
      { node: FolderNode; parentId: string | null }
    >();
    const visit = (nodes: FolderNode[], parentId: string | null) => {
      for (const node of nodes) {
        folders.set(node.id, { node, parentId });
        visit(node.children, node.id);
      }
    };
    visit(tree, null);
    return folders;
  }, [tree]);

  const ancestorsOf = (id: string | null) => {
    const ids: string[] = [];
    let parentId = id ? index.get(id)?.parentId : null;
    while (parentId) {
      ids.push(parentId);
      parentId = index.get(parentId)?.parentId;
    }
    return ids;
  };

  // The open folder's parents start open, so it's in view. The cookie has
  // every tree's open folders; this one keeps its own.
  const [open, setOpen] = useState(
    () =>
      new Set([
        ...initialOpen.filter((id) => index.has(id)),
        ...ancestorsOf(activeId),
      ]),
  );
  const [shownActiveId, setShownActiveId] = useState(activeId);
  if (activeId !== shownActiveId) {
    setShownActiveId(activeId);
    const ancestors = ancestorsOf(activeId);
    if (ancestors.some((id) => !open.has(id))) {
      setOpen(new Set([...open, ...ancestors]));
    }
  }

  // Remember which folders are open, leaving out ones that are gone, and
  // leaving other trees' as they are.
  useEffect(() => {
    saveOpenFolders(
      replaceOpenFolders(
        readOpenFolders(),
        [...index.keys(), ...open],
        [...open].filter((id) => index.has(id)),
      ),
    );
  }, [open, index]);

  const [deleting, setDeleting] = useState<FolderNode | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [moving, setMoving] = useState<{
    folder: FolderNode;
    parentId: string | null;
  } | null>(null);
  const [moveOpen, setMoveOpen] = useState(false);

  const openFolder = (id: string) =>
    setOpen((current) =>
      current.has(id) ? current : new Set([...current, id]),
    );

  const value: TreeContextValue = {
    workspaceId,
    libraries,
    indent: depth - 1,
    open,
    activeId,
    editing,
    toggle: (id) =>
      setOpen((current) => {
        const next = new Set(current);
        if (!next.delete(id)) next.add(id);
        return next;
      }),
    startCreate: (parentId) => {
      if (parentId) openFolder(parentId);
      setEditing({ kind: "create", parentId });
    },
    startRename: (id) => setEditing({ kind: "rename", id }),
    stopEditing: () => setEditing(null),
    create: async (parentId, name) => {
      try {
        const result = await createFolderAction({
          name,
          parentId,
          ...(workspaceId && { workspaceId }),
        });
        if (!result.ok) return failureMessage(result, "create");
        toast.success(`Created folder “${shorten(result.data.name)}”`);
        startTransition(() => setEditing(null));
        return null;
      } catch {
        return `Couldn't create the folder. ${OFFLINE}`;
      }
    },
    rename: async (id, name) => {
      try {
        const result = await renameFolderAction(id, { name });
        if (!result.ok) return failureMessage(result, "rename");
        toast.success(`Renamed to “${shorten(result.data.name)}”`);
        startTransition(() => setEditing(null));
        return null;
      } catch {
        return `Couldn't rename the folder. ${OFFLINE}`;
      }
    },
    startDelete: (folder) => {
      setDeleting(folder);
      setDeleteOpen(true);
    },
    startMove: (folder, parentId) => {
      setMoving({ folder, parentId });
      setMoveOpen(true);
    },
    expand: openFolder,
    reorder: (folderId, parentId, position) => {
      startTransition(async () => {
        try {
          const result = await moveFolderAction(folderId, {
            parentId,
            position,
          });
          if (!result.ok) toast.error(failureMessage(result, "move"));
        } catch {
          toast.error(`Couldn't move the folder. ${OFFLINE}`);
        }
      });
    },
    closeMobileSidebar: () => setOpenMobile(false),
  };

  const deletingParentId = deleting ? index.get(deleting.id)?.parentId : null;
  const deletingParent = deletingParentId
    ? (index.get(deletingParentId)?.node ?? null)
    : null;

  // After a delete, leave the folder's page if it's gone, then refresh the
  // tree. The delete action doesn't refresh by itself, so the page never
  // shows "not found" for the folder that was just deleted.
  function afterDelete(folder: FolderNode, contents: FolderDeleteOption) {
    const removed = new Set([folder.id]);
    if (contents === "trash") {
      const visit = (node: FolderNode) =>
        node.children.forEach((child) => {
          removed.add(child.id);
          visit(child);
        });
      visit(folder);
    }
    if (activeId && removed.has(activeId)) {
      router.replace(
        deletingParent
          ? `/folders/${deletingParent.id}`
          : libraryPath(workspaceId),
      );
    }
    router.refresh();
  }

  const creatingAtTop = editing?.kind === "create" && editing.parentId === null;

  return (
    <TreeContext value={value}>
      <ul {...list} className="flex flex-col gap-px">
        {tree.map((node, index) => (
          <FolderItem
            key={node.id}
            node={node}
            depth={depth}
            index={index}
            siblings={tree.length}
            parentId={null}
            ancestorIds={[]}
          />
        ))}
        {creatingAtTop ? (
          <NewFolderRow
            depth={depth}
            label="Name for the new folder"
            onSubmit={(name) => value.create(null, name)}
            onCancel={value.stopEditing}
          />
        ) : null}
        {tree.length > 0 ? (
          <UnfiledItem
            depth={depth}
            count={unfiledCount}
            active={unfiledActive}
            onClick={value.closeMobileSidebar}
          />
        ) : null}
      </ul>

      <MoveFolderDialog
        open={moveOpen}
        onOpenChange={setMoveOpen}
        folder={
          moving
            ? {
                id: moving.folder.id,
                name: moving.folder.name,
                workspaceId,
                parentId: moving.parentId,
                ids: treeIds([moving.folder]),
              }
            : null
        }
        libraries={libraries}
      />

      <DeleteFolderDialog
        folder={deleting}
        parent={deletingParent}
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        onDeleted={(contents) => {
          if (deleting) afterDelete(deleting, contents);
        }}
      />
    </TreeContext>
  );
}

/** The last row of the tree: prompts in no folder. */
function UnfiledItem({
  depth,
  count,
  active,
  onClick,
}: {
  depth: number;
  count: number;
  active: boolean;
  onClick: () => void;
}) {
  const { workspaceId, libraries } = useTree();
  // Prompts dropped here leave their folders.
  const key = `unfiled:${workspaceId ?? "own"}`;
  const { setNodeRef } = useDroppable({
    id: key,
    data: dropData({ kind: "unfiled", workspaceId }, libraries),
  });
  const { hint } = useDragState();
  return (
    <li>
      <div
        ref={setNodeRef}
        data-active={active || undefined}
        data-drop={hint?.key === key ? hint.position : undefined}
        className={cn(rowClass, "relative")}
        style={folderIndent(depth)}
      >
        <span className="size-5 shrink-0" aria-hidden />
        <Link
          href={unfiledPath(workspaceId)}
          aria-current={active ? "page" : undefined}
          onClick={onClick}
          className="flex min-w-0 flex-1 items-center gap-2 self-stretch rounded-sm px-1 outline-hidden focus-visible:ring-2 focus-visible:ring-sidebar-ring"
        >
          <Inbox className="size-4 shrink-0" aria-hidden />
          <span className="truncate">Unfiled</span>
          <SidebarPromptCount count={count} />
        </Link>
        {/* Lines the count up with the folders', which have a menu here. */}
        <span className="size-6 shrink-0" aria-hidden />
      </div>
    </li>
  );
}

function FolderItem({
  node,
  depth,
  index,
  siblings,
  parentId,
  ancestorIds,
}: {
  node: FolderNode;
  depth: number;
  /** Its place among its parent's folders, from 0. */
  index: number;
  /** How many folders its parent has. */
  siblings: number;
  parentId: string | null;
  /** Its parents, top level first. */
  ancestorIds: string[];
}) {
  const tree = useTree();
  const listId = useId();
  const [menuOpen, setMenuOpen] = useState(false);

  const creatingHere =
    tree.editing?.kind === "create" && tree.editing.parentId === node.id;
  const renaming =
    tree.editing?.kind === "rename" && tree.editing.id === node.id;
  const hasChildren = node.children.length > 0 || creatingHere;
  const expanded = hasChildren && (tree.open.has(node.id) || creatingHere);
  const active = tree.activeId === node.id;
  const Icon = expanded ? FolderOpen : Folder;

  // The row is a drop target for prompts and folders, and can be dragged to
  // reorder or nest it.
  const drop = useDroppable({
    id: `folder:${node.id}`,
    data: dropData(
      {
        kind: "folder",
        folderId: node.id,
        name: node.name,
        workspaceId: tree.workspaceId,
        parentId,
        index,
        ancestorIds,
      },
      tree.libraries,
    ),
  });
  const drag = useDraggable({
    id: `drag-folder:${node.id}`,
    data: dragData({
      kind: "folder",
      id: node.id,
      name: node.name,
      workspaceId: tree.workspaceId,
      parentId,
      index,
    }),
    disabled: renaming,
  });
  const { hint } = useDragState();
  const dropHere = hint?.key === `folder:${node.id}` ? hint.position : null;

  // Hovering over a closed folder while dragging opens it, so its subfolders
  // can be reached.
  const { expand } = tree;
  useEffect(() => {
    if (dropHere !== "inside" || expanded || node.children.length === 0) {
      return;
    }
    const timer = setTimeout(() => expand(node.id), 700);
    return () => clearTimeout(timer);
  }, [dropHere, expanded, node.children.length, node.id, expand]);

  return (
    <li>
      {/* Renaming swaps the link for a text box, and keeps the rest of the
          row, so the menu that started it isn't removed while it's open. */}
      <div
        ref={(element) => {
          drop.setNodeRef(element);
          drag.setNodeRef(element);
        }}
        {...drag.listeners}
        data-active={active || undefined}
        data-drop={dropHere ?? undefined}
        data-dragging={drag.isDragging || undefined}
        className={cn(
          rowClass,
          "group/folder relative [-webkit-touch-callout:none] data-dragging:opacity-50",
        )}
        style={folderIndent(depth)}
        onContextMenu={(event) => {
          event.preventDefault();
          setMenuOpen(true);
        }}
      >
        {hasChildren ? (
          <button
            type="button"
            aria-expanded={expanded}
            aria-controls={listId}
            aria-label={`${expanded ? "Hide" : "Show"} the folders in “${node.name}”`}
            onClick={() => tree.toggle(node.id)}
            className="flex size-5 shrink-0 items-center justify-center rounded-sm text-sidebar-foreground/70 outline-hidden hover:text-sidebar-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring"
          >
            <ChevronRight
              className={cn(
                "size-3.5 transition-transform",
                expanded && "rotate-90",
              )}
              aria-hidden
            />
          </button>
        ) : (
          <span className="size-5 shrink-0" aria-hidden />
        )}
        {renaming ? (
          <InlineNameInput
            label={`New name for “${node.name}”`}
            maxLength={FOLDER_LIMITS.name}
            defaultValue={node.name}
            onSubmit={(name) => tree.rename(node.id, name)}
            onCancel={tree.stopEditing}
          />
        ) : (
          <Link
            href={`/folders/${node.id}`}
            aria-current={active ? "page" : undefined}
            onClick={tree.closeMobileSidebar}
            className="flex min-w-0 flex-1 items-center gap-2 self-stretch rounded-sm px-1 outline-hidden focus-visible:ring-2 focus-visible:ring-sidebar-ring"
          >
            <Icon className="size-4 shrink-0" aria-hidden />
            <span className="truncate">{node.name}</span>
            <SidebarPromptCount count={node.promptCount} />
          </Link>
        )}
        <FolderMenu
          node={node}
          depth={depth}
          index={index}
          siblings={siblings}
          parentId={parentId}
          open={menuOpen}
          onOpenChange={setMenuOpen}
        />
      </div>

      {hasChildren ? (
        <ul id={listId} hidden={!expanded} className="flex flex-col gap-px">
          {node.children.map((child, childIndex) => (
            <FolderItem
              key={child.id}
              node={child}
              depth={depth + 1}
              index={childIndex}
              siblings={node.children.length}
              parentId={node.id}
              ancestorIds={[...ancestorIds, node.id]}
            />
          ))}
          {creatingHere ? (
            <NewFolderRow
              depth={depth + 1}
              label={`Name for the new folder in “${node.name}”`}
              onSubmit={(name) => tree.create(node.id, name)}
              onCancel={tree.stopEditing}
            />
          ) : null}
        </ul>
      ) : null}
    </li>
  );
}

function FolderMenu({
  node,
  depth,
  index,
  siblings,
  parentId,
  open,
  onOpenChange,
}: {
  node: FolderNode;
  depth: number;
  index: number;
  siblings: number;
  parentId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const tree = useTree();
  // New subfolder and Rename put a text box in the tree and focus it. The menu
  // mustn't then move focus back to its button as it closes.
  const keepFocus = useRef(false);
  const atDepthLimit = depth - tree.indent >= FOLDER_LIMITS.depth;
  const withTextBox = (action: () => void) => () => {
    keepFocus.current = true;
    action();
  };

  return (
    <DropdownMenu
      open={open}
      onOpenChange={(next) => {
        if (next) keepFocus.current = false;
        onOpenChange(next);
      }}
    >
      <DropdownMenuTrigger
        render={
          <button
            type="button"
            aria-label={`More for “${shorten(node.name)}”`}
            className="flex size-6 shrink-0 items-center justify-center rounded-sm text-sidebar-foreground/70 outline-hidden hover:bg-sidebar-accent hover:text-sidebar-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring data-popup-open:opacity-100 md:opacity-0 md:group-focus-within/folder:opacity-100 md:group-hover/folder:opacity-100"
          />
        }
      >
        <MoreHorizontal className="size-4" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        className="w-48"
        finalFocus={() => !keepFocus.current}
      >
        <DropdownMenuItem
          disabled={atDepthLimit}
          onClick={withTextBox(() => tree.startCreate(node.id))}
        >
          <FolderPlus />
          {atDepthLimit
            ? `Folders nest ${FOLDER_LIMITS.depth} levels at most`
            : "New subfolder"}
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={withTextBox(() => tree.startRename(node.id))}
        >
          <Pencil />
          Rename
        </DropdownMenuItem>
        {/* The keyboard way to do what dragging does. */}
        <DropdownMenuItem onClick={() => tree.startMove(node, parentId)}>
          <FolderInput />
          Move to…
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={index === 0}
          onClick={() => tree.reorder(node.id, parentId, index - 1)}
        >
          <ArrowUp />
          Move up
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={index === siblings - 1}
          onClick={() => tree.reorder(node.id, parentId, index + 1)}
        >
          <ArrowDown />
          Move down
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          variant="destructive"
          onClick={() => tree.startDelete(node)}
        >
          <Trash2 />
          Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
