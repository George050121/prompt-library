"use client";

import { useDroppable } from "@dnd-kit/core";
import {
  ChevronRight,
  FolderPlus,
  MoreHorizontal,
  Plus,
  Tags,
  Trash2,
  Users,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { startTransition, useId, useRef, useState } from "react";
import { toast } from "sonner";

import { dropData, useDragState } from "@/components/dnd/drag-state";
import {
  type FolderEditing,
  folderIndent,
  LibraryFolders,
  rowClass,
} from "@/components/folders/folder-tree";
import { InlineNameInput } from "@/components/inline-name-input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLinkItem,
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
import type { FolderNode } from "@/lib/folder-tree";
import { shorten } from "@/lib/format";
import { libraryPath, trashPath, workspaceIdFrom } from "@/lib/library/paths";
import type { LibraryChoice } from "@/lib/library/types";
import { cn } from "@/lib/utils";
import { createWorkspaceAction } from "@/lib/workspaces/actions";
import { WORKSPACE_LIMITS } from "@/lib/workspaces/schemas";
import type { WorkspaceSummary } from "@/lib/workspaces/service";

import { actionMessage, OFFLINE } from "./messages";

/** A workspace in the sidebar, with its folders. */
export type SidebarWorkspace = WorkspaceSummary & {
  tree: FolderNode[];
  /** Its prompts in no folder. */
  unfiledCount: number;
};

/**
 * The signed-in user's workspaces in the sidebar, each a link to its prompts
 * with its folders under it, open to start with. Prompts and folders can be
 * dragged onto a workspace or its folders to share them. "New workspace"
 * makes one, with the user as its admin, and opens its Members page to
 * invite people. Reads the URL, so it must sit inside <Suspense>.
 */
export function WorkspaceList({
  workspaces,
  libraries,
  initialOpen,
}: {
  workspaces: SidebarWorkspace[];
  /** Every library, for Move to…: the user's own first, then workspaces. */
  libraries: LibraryChoice[];
  /** The folders that were open last time, from the cookie. */
  initialOpen: string[];
}) {
  const router = useRouter();
  const { setOpenMobile } = useSidebar();
  const [creating, setCreating] = useState(false);

  async function create(name: string): Promise<string | null> {
    try {
      const result = await createWorkspaceAction({ name });
      if (!result.ok) return actionMessage(result, "create the workspace");
      toast.success(`Created “${shorten(result.data.name)}”`);
      startTransition(() => {
        setCreating(false);
        setOpenMobile(false);
        // Its Members page, where the invite link is.
        router.push(`/workspaces/${result.data.id}/members`);
      });
      return null;
    } catch {
      return `Couldn't create the workspace. ${OFFLINE}`;
    }
  }

  return (
    <SidebarGroup className="group-data-[collapsible=icon]:hidden">
      <SidebarGroupLabel>Workspaces</SidebarGroupLabel>
      <SidebarGroupAction
        title="New workspace"
        onClick={() => setCreating(true)}
      >
        <Plus />
        <span className="sr-only">New workspace</span>
      </SidebarGroupAction>
      <SidebarGroupContent>
        {workspaces.length === 0 && !creating ? (
          <p className="px-2 py-1 text-xs text-sidebar-foreground/60">
            Share prompts with your team
          </p>
        ) : (
          <nav aria-label="Workspaces">
            <ul className="flex flex-col gap-px">
              {workspaces.map((workspace) => (
                <WorkspaceItem
                  key={workspace.id}
                  workspace={workspace}
                  libraries={libraries}
                  initialOpen={initialOpen}
                />
              ))}
              {creating ? (
                <li className="flex items-start gap-2 pr-1 pl-2">
                  <Users
                    className="mt-2.5 size-4 shrink-0 text-sidebar-foreground/70"
                    aria-hidden
                  />
                  <InlineNameInput
                    label="Name for the new workspace"
                    maxLength={WORKSPACE_LIMITS.name}
                    onSubmit={create}
                    onCancel={() => setCreating(false)}
                  />
                </li>
              ) : null}
            </ul>
          </nav>
        )}
      </SidebarGroupContent>
    </SidebarGroup>
  );
}

function WorkspaceItem({
  workspace,
  libraries,
  initialOpen,
}: {
  workspace: SidebarWorkspace;
  libraries: LibraryChoice[];
  initialOpen: string[];
}) {
  const { setOpenMobile } = useSidebar();
  const pathname = usePathname();
  const unfiled = useSearchParams().get("folder") === "none";
  const listId = useId();
  const [expanded, setExpanded] = useState(true);
  const [editing, setEditing] = useState<FolderEditing>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  const href = libraryPath(workspace.id);
  // Its pages highlight it, except its Unfiled, which has its own row.
  const onUnfiled = pathname === href && unfiled;
  const active = workspaceIdFrom(pathname) === workspace.id && !onUnfiled;
  const onPrompts = pathname === href && !unfiled;
  const creatingAtTop = editing?.kind === "create" && editing.parentId === null;
  const hasFolders = workspace.tree.length > 0 || creatingAtTop;
  const showFolders = hasFolders && (expanded || creatingAtTop);

  // Prompts dropped here go to its Unfiled, and a folder to its top level.
  const key = `workspace:${workspace.id}`;
  const { setNodeRef } = useDroppable({
    id: key,
    data: dropData(
      { kind: "workspace", workspaceId: workspace.id, name: workspace.name },
      libraries,
    ),
  });
  const { hint } = useDragState();

  return (
    <li>
      <div
        ref={setNodeRef}
        data-active={active || undefined}
        data-drop={hint?.key === key ? hint.position : undefined}
        className={cn(rowClass, "group/folder relative")}
        style={folderIndent(1)}
        onContextMenu={(event) => {
          event.preventDefault();
          setMenuOpen(true);
        }}
      >
        {hasFolders ? (
          <button
            type="button"
            aria-expanded={showFolders}
            aria-controls={listId}
            aria-label={`${showFolders ? "Hide" : "Show"} the folders in “${workspace.name}”`}
            onClick={() => setExpanded(!showFolders)}
            className="flex size-5 shrink-0 items-center justify-center rounded-sm text-sidebar-foreground/70 outline-hidden hover:text-sidebar-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring"
          >
            <ChevronRight
              className={cn(
                "size-3.5 transition-transform",
                showFolders && "rotate-90",
              )}
              aria-hidden
            />
          </button>
        ) : (
          <span className="size-5 shrink-0" aria-hidden />
        )}
        <Link
          href={href}
          aria-current={onPrompts ? "page" : undefined}
          onClick={() => setOpenMobile(false)}
          className="flex min-w-0 flex-1 items-center gap-2 self-stretch rounded-sm px-1 outline-hidden focus-visible:ring-2 focus-visible:ring-sidebar-ring"
        >
          <Users
            className="size-4 shrink-0 text-sidebar-foreground/70"
            aria-hidden
          />
          <span className="truncate">{workspace.name}</span>
        </Link>
        <WorkspaceMenu
          workspace={workspace}
          open={menuOpen}
          onOpenChange={setMenuOpen}
          onNewFolder={() => {
            setExpanded(true);
            setEditing({ kind: "create", parentId: null });
          }}
        />
      </div>

      {hasFolders ? (
        <LibraryFolders
          id={listId}
          hidden={!showFolders}
          aria-label={`Folders in ${workspace.name}`}
          workspaceId={workspace.id}
          tree={workspace.tree}
          initialOpen={initialOpen}
          unfiledCount={workspace.unfiledCount}
          unfiledActive={onUnfiled}
          libraries={libraries}
          editing={editing}
          onEditingChange={setEditing}
          depth={2}
        />
      ) : null}
    </li>
  );
}

/** A workspace's "…" menu: a new folder, and its other pages. */
function WorkspaceMenu({
  workspace,
  open,
  onOpenChange,
  onNewFolder,
}: {
  workspace: SidebarWorkspace;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onNewFolder: () => void;
}) {
  const { setOpenMobile } = useSidebar();
  // New folder puts a text box in the tree and focuses it. The menu mustn't
  // then move focus back to its button as it closes.
  const keepFocus = useRef(false);
  const go = () => setOpenMobile(false);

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
            aria-label={`More for “${shorten(workspace.name)}”`}
            className="flex size-6 shrink-0 items-center justify-center rounded-sm text-sidebar-foreground/70 outline-hidden hover:bg-sidebar-accent hover:text-sidebar-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring data-popup-open:opacity-100 md:opacity-0 md:group-focus-within/folder:opacity-100 md:group-hover/folder:opacity-100"
          />
        }
      >
        <MoreHorizontal className="size-4" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        className="w-52"
        finalFocus={() => !keepFocus.current}
      >
        <DropdownMenuItem
          onClick={() => {
            keepFocus.current = true;
            onNewFolder();
          }}
        >
          <FolderPlus />
          New folder
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuLinkItem
          closeOnClick
          onClick={go}
          render={<Link href={trashPath(workspace.id)} />}
        >
          <Trash2 />
          Trash
        </DropdownMenuLinkItem>
        <DropdownMenuLinkItem
          closeOnClick
          onClick={go}
          render={<Link href={`/workspaces/${workspace.id}/categories`} />}
        >
          <Tags />
          Categories and tags
        </DropdownMenuLinkItem>
        <DropdownMenuLinkItem
          closeOnClick
          onClick={go}
          render={<Link href={`/workspaces/${workspace.id}/members`} />}
        >
          <Users />
          Members
        </DropdownMenuLinkItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
