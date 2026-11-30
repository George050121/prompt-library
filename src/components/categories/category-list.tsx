"use client";

import { MoreHorizontal, Palette, Pencil, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { startTransition, useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import { InlineNameInput } from "@/components/inline-name-input";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  SidebarGroup,
  SidebarGroupAction,
  SidebarGroupContent,
  SidebarGroupLabel,
  useSidebar,
} from "@/components/ui/sidebar";
import {
  createCategoryAction,
  deleteCategoryAction,
  updateCategoryAction,
} from "@/lib/categories/actions";
import { CATEGORY_LIMITS } from "@/lib/categories/schemas";
import type { CategoryWithCount } from "@/lib/categories/service";
import { CATEGORY_COLORS, categoryStyle } from "@/lib/category-colors";
import { pluralize, shorten } from "@/lib/format";
import type { ActionFailure } from "@/lib/prompts/actions";
import { cn } from "@/lib/utils";

const OFFLINE = "Check your connection and try again.";

const rowClass =
  "group/category flex min-h-8 items-center gap-0.5 rounded-md pr-1 pl-1 text-sm text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground data-active:bg-sidebar-accent data-active:font-medium data-active:text-sidebar-accent-foreground";

const colorName = (color: string) =>
  color.charAt(0).toUpperCase() + color.slice(1);

function failureMessage(failure: ActionFailure, task: string): string {
  if (failure.error === "not_found") {
    return "This category no longer exists. It may have been deleted.";
  }
  return Object.values(failure.fieldErrors).flat()[0] ?? `Couldn't ${task} it.`;
}

/** The category whose page is open, from a path such as /categories/abc. */
function categoryIdFrom(pathname: string | null): string | null {
  const match = pathname?.match(/^\/categories\/([^/]+)/);
  return match?.[1] ? decodeURIComponent(match[1]) : null;
}

function ColorDot({ color }: { color: string }) {
  return (
    <span
      className={cn("size-2.5 shrink-0 rounded-full", categoryStyle(color).dot)}
      aria-hidden
    />
  );
}

/**
 * The signed-in user's categories in the sidebar, each with its color, a
 * prompt count and a link to its prompts. "New category" adds one; each
 * category's "…" menu (right-click opens it too) renames, recolors or
 * deletes it.
 */
export function CategoryList({
  categories,
}: {
  categories: CategoryWithCount[];
}) {
  const router = useRouter();
  const { setOpenMobile } = useSidebar();
  const activeId = categoryIdFrom(usePathname());
  const [creating, setCreating] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<CategoryWithCount | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);

  async function create(name: string): Promise<string | null> {
    try {
      const result = await createCategoryAction({ name });
      if (!result.ok) return failureMessage(result, "create");
      toast.success(`Created category “${shorten(result.data.name)}”`);
      startTransition(() => setCreating(false));
      return null;
    } catch {
      return `Couldn't create the category. ${OFFLINE}`;
    }
  }

  async function rename(id: string, name: string): Promise<string | null> {
    try {
      const result = await updateCategoryAction(id, { name });
      if (!result.ok) return failureMessage(result, "rename");
      toast.success(`Renamed to “${shorten(result.data.name)}”`);
      startTransition(() => setRenamingId(null));
      return null;
    } catch {
      return `Couldn't rename the category. ${OFFLINE}`;
    }
  }

  function recolor(id: string, color: string) {
    startTransition(async () => {
      try {
        const result = await updateCategoryAction(id, { color });
        if (!result.ok) toast.error(failureMessage(result, "recolor"));
      } catch {
        toast.error(`Couldn't change the color. ${OFFLINE}`);
      }
    });
  }

  // After a delete, leave the category's page if it's open, then refresh the
  // list. The action doesn't refresh by itself, so the page never shows
  // "not found" for the category that was just deleted.
  function afterDelete(category: CategoryWithCount) {
    if (activeId === category.id) router.replace("/");
    router.refresh();
  }

  return (
    <SidebarGroup className="group-data-[collapsible=icon]:hidden">
      <SidebarGroupLabel>Categories</SidebarGroupLabel>
      <SidebarGroupAction
        title="New category"
        onClick={() => setCreating(true)}
      >
        <Plus />
        <span className="sr-only">New category</span>
      </SidebarGroupAction>
      <SidebarGroupContent>
        {categories.length === 0 && !creating ? (
          <p className="px-2 py-1 text-xs text-sidebar-foreground/60">
            No categories yet
          </p>
        ) : (
          <nav aria-label="Categories">
            <ul className="flex flex-col gap-px">
              {categories.map((category) => (
                <CategoryItem
                  key={category.id}
                  category={category}
                  active={activeId === category.id}
                  renaming={renamingId === category.id}
                  onOpen={() => setOpenMobile(false)}
                  onRename={(name) => rename(category.id, name)}
                  onStartRename={() => setRenamingId(category.id)}
                  onStopRename={() => setRenamingId(null)}
                  onRecolor={(color) => recolor(category.id, color)}
                  onDelete={() => {
                    setDeleting(category);
                    setDeleteOpen(true);
                  }}
                />
              ))}
              {creating ? (
                <li className="flex items-start gap-2 pr-1 pl-3">
                  <span className="mt-3 size-2.5 shrink-0" aria-hidden />
                  <InlineNameInput
                    label="Name for the new category"
                    maxLength={CATEGORY_LIMITS.name}
                    onSubmit={create}
                    onCancel={() => setCreating(false)}
                  />
                </li>
              ) : null}
            </ul>
          </nav>
        )}
      </SidebarGroupContent>

      <DeleteCategoryDialog
        category={deleting}
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        onDeleted={afterDelete}
      />
    </SidebarGroup>
  );
}

function CategoryItem({
  category,
  active,
  renaming,
  onOpen,
  onRename,
  onStartRename,
  onStopRename,
  onRecolor,
  onDelete,
}: {
  category: CategoryWithCount;
  active: boolean;
  renaming: boolean;
  onOpen: () => void;
  onRename: (name: string) => Promise<string | null>;
  onStartRename: () => void;
  onStopRename: () => void;
  onRecolor: (color: string) => void;
  onDelete: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  // Rename puts a text box in the row and focuses it. The menu mustn't then
  // move focus back to its button as it closes.
  const keepFocus = useRef(false);

  return (
    <li>
      {/* Renaming swaps the link for a text box, and keeps the rest of the
          row, so the menu that started it isn't removed while it's open. */}
      <div
        data-active={active || undefined}
        className={rowClass}
        onContextMenu={(event) => {
          event.preventDefault();
          setMenuOpen(true);
        }}
      >
        {renaming ? (
          <div className="flex min-w-0 flex-1 items-center gap-2 pl-2">
            <ColorDot color={category.color} />
            <InlineNameInput
              label={`New name for “${category.name}”`}
              defaultValue={category.name}
              maxLength={CATEGORY_LIMITS.name}
              onSubmit={onRename}
              onCancel={onStopRename}
            />
          </div>
        ) : (
          <Link
            href={`/categories/${category.id}`}
            aria-current={active ? "page" : undefined}
            aria-label={`${category.name}, ${pluralize(category.promptCount, "prompt")}`}
            onClick={onOpen}
            className="flex min-w-0 flex-1 items-center gap-2 self-stretch rounded-sm px-2 outline-hidden focus-visible:ring-2 focus-visible:ring-sidebar-ring"
          >
            <ColorDot color={category.color} />
            <span className="truncate">{category.name}</span>
            <span
              className="ml-auto pl-1 text-xs text-sidebar-foreground/60 tabular-nums"
              aria-hidden
            >
              {category.promptCount}
            </span>
          </Link>
        )}
        <DropdownMenu
          open={menuOpen}
          onOpenChange={(next) => {
            if (next) keepFocus.current = false;
            setMenuOpen(next);
          }}
        >
          <DropdownMenuTrigger
            render={
              <button
                type="button"
                aria-label={`More for “${shorten(category.name)}”`}
                className="flex size-6 shrink-0 items-center justify-center rounded-sm text-sidebar-foreground/70 outline-hidden hover:bg-sidebar-accent hover:text-sidebar-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring data-popup-open:opacity-100 md:opacity-0 md:group-focus-within/category:opacity-100 md:group-hover/category:opacity-100"
              />
            }
          >
            <MoreHorizontal className="size-4" aria-hidden />
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="start"
            className="w-44"
            finalFocus={() => !keepFocus.current}
          >
            <DropdownMenuItem
              onClick={() => {
                keepFocus.current = true;
                onStartRename();
              }}
            >
              <Pencil />
              Rename
            </DropdownMenuItem>
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>
                <Palette />
                Color
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent className="w-36">
                <DropdownMenuRadioGroup
                  value={category.color}
                  onValueChange={(color: string) => onRecolor(color)}
                >
                  {CATEGORY_COLORS.map((color) => (
                    <DropdownMenuRadioItem key={color} value={color}>
                      <ColorDot color={color} />
                      {colorName(color)}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuSubContent>
            </DropdownMenuSub>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onClick={onDelete}>
              <Trash2 />
              Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </li>
  );
}

/** Asks before deleting a category, saying how many prompts lose it. */
function DeleteCategoryDialog({
  category,
  open,
  onOpenChange,
  onDeleted,
}: {
  category: CategoryWithCount | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called once it's gone, inside a transition. */
  onDeleted: (category: CategoryWithCount) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [deleting, startDelete] = useTransition();
  if (!category) return null;
  const name = shorten(category.name);

  function confirm() {
    if (!category) return;
    const deleted = category;
    setError(null);
    startDelete(async () => {
      let message: string | null = null;
      try {
        const result = await deleteCategoryAction(deleted.id);
        if (result.ok) toast(`Deleted “${name}”.`);
        else message = failureMessage(result, "delete");
      } catch {
        message = `Couldn't delete the category. ${OFFLINE}`;
      }
      // Updates after an await need their own transition to stay part of this one.
      startTransition(() => {
        if (message) {
          setError(message);
          return;
        }
        onOpenChange(false);
        onDeleted(deleted);
      });
    });
  }

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (deleting) return;
        onOpenChange(next);
        if (!next) setError(null);
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete “{name}”?</AlertDialogTitle>
          <AlertDialogDescription>
            {category.promptCount > 0
              ? `${pluralize(category.promptCount, "prompt")} ${category.promptCount === 1 ? "uses" : "use"} it. ${category.promptCount === 1 ? "It keeps" : "They keep"} everything else and just won’t have a category.`
              : "No prompts use it."}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            onClick={confirm}
            disabled={deleting}
          >
            {deleting ? "Deleting…" : "Delete category"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
