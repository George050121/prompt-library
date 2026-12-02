"use client";

import { MoreHorizontal, Palette, Pencil, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { startTransition, useRef, useState } from "react";
import { toast } from "sonner";

import { InlineNameInput } from "@/components/inline-name-input";
import { Button } from "@/components/ui/button";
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
  createCategoryAction,
  updateCategoryAction,
} from "@/lib/categories/actions";
import { CATEGORY_LIMITS } from "@/lib/categories/schemas";
import type { CategoryWithCount } from "@/lib/categories/service";
import { CATEGORY_COLORS } from "@/lib/category-colors";
import { pluralize, shorten } from "@/lib/format";

import {
  ColorDot,
  colorName,
  DeleteCategoryDialog,
  failureMessage,
} from "./category-list";

const OFFLINE = "Check your connection and try again.";

/**
 * A workspace's categories on a page, as the sidebar shows the user's own:
 * each with its color, a prompt count and a link to its prompts. "New
 * category" adds one; each one's "…" menu renames, recolors or deletes it.
 */
export function CategoryManager({
  categories,
  workspaceId,
}: {
  categories: CategoryWithCount[];
  /** The workspace the categories are in. */
  workspaceId: string;
}) {
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<CategoryWithCount | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  // Rename puts a text box in the row and focuses it. The menu mustn't then
  // move focus back to its button as it closes.
  const keepFocus = useRef(false);

  async function create(name: string): Promise<string | null> {
    try {
      const result = await createCategoryAction({ name, workspaceId });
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

  return (
    <div className="space-y-4">
      {categories.length === 0 && !creating ? (
        <p className="text-sm text-muted-foreground">No categories yet.</p>
      ) : (
        <ul
          aria-label="Categories"
          className="divide-y overflow-hidden rounded-xl border bg-card"
        >
          {categories.map((category) => (
            <li
              key={category.id}
              className="flex min-h-12 items-center gap-3 px-4 py-2"
            >
              <ColorDot color={category.color} />
              {renamingId === category.id ? (
                <div className="min-w-0 flex-1">
                  <InlineNameInput
                    label={`New name for “${category.name}”`}
                    defaultValue={category.name}
                    maxLength={CATEGORY_LIMITS.name}
                    onSubmit={(name) => rename(category.id, name)}
                    onCancel={() => setRenamingId(null)}
                  />
                </div>
              ) : (
                <Link
                  href={`/categories/${category.id}`}
                  className="min-w-0 flex-1 truncate font-medium hover:underline"
                >
                  {category.name}
                </Link>
              )}
              <span className="shrink-0 text-sm text-muted-foreground tabular-nums">
                {pluralize(category.promptCount, "prompt")}
              </span>
              <DropdownMenu
                onOpenChange={(open) => {
                  if (open) keepFocus.current = false;
                }}
              >
                <DropdownMenuTrigger
                  render={
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`More for “${shorten(category.name)}”`}
                    />
                  }
                >
                  <MoreHorizontal aria-hidden />
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="end"
                  className="w-44"
                  finalFocus={() => !keepFocus.current}
                >
                  <DropdownMenuItem
                    onClick={() => {
                      keepFocus.current = true;
                      setRenamingId(category.id);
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
                        onValueChange={(color: string) =>
                          recolor(category.id, color)
                        }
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
                  <DropdownMenuItem
                    variant="destructive"
                    onClick={() => {
                      setDeleting(category);
                      setDeleteOpen(true);
                    }}
                  >
                    <Trash2 />
                    Delete
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </li>
          ))}
          {creating ? (
            <li className="flex min-h-12 items-center gap-3 px-4 py-2">
              <span className="size-2.5 shrink-0" aria-hidden />
              <div className="min-w-0 flex-1">
                <InlineNameInput
                  label="Name for the new category"
                  maxLength={CATEGORY_LIMITS.name}
                  onSubmit={create}
                  onCancel={() => setCreating(false)}
                />
              </div>
            </li>
          ) : null}
        </ul>
      )}

      {creating ? null : (
        <Button variant="outline" onClick={() => setCreating(true)}>
          <Plus data-icon="inline-start" aria-hidden />
          New category
        </Button>
      )}

      <DeleteCategoryDialog
        category={deleting}
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        onDeleted={() => router.refresh()}
      />
    </div>
  );
}
