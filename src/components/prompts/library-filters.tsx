"use client";

import {
  ChevronDown,
  Folder,
  Hash,
  Loader2,
  Shapes,
  Star,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useOptimistic, useRef, useTransition } from "react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { categoryStyle } from "@/lib/category-colors";
import type { FolderNode } from "@/lib/folder-tree";
import {
  hasFilters,
  type LibraryFilters,
  type LibraryParams,
  libraryHref,
  NO_FILTERS,
  type TagMatch,
} from "@/lib/library-params";
import type { CategoryOption, TagOption } from "@/lib/prompts/form-values";
import { cn } from "@/lib/utils";

type FilterParams = LibraryParams & { filters: LibraryFilters };

// Menu values for "no filter" and "in none". IDs are never these.
const ANY = "any";
const NONE = "none";

type FlatFolder = {
  id: string;
  name: string;
  path: string;
  depth: number;
  hasSubfolders: boolean;
};

/** Folders in tree order, each with its depth and full path. */
function flatten(tree: FolderNode[], depth = 0, prefix = ""): FlatFolder[] {
  return tree.flatMap((node) => {
    const path = prefix ? `${prefix} / ${node.name}` : node.name;
    return [
      {
        id: node.id,
        name: node.name,
        path,
        depth,
        hasSubfolders: node.children.length > 0,
      },
      ...flatten(node.children, depth + 1, path),
    ];
  });
}

const toValue = (id: string | null | undefined) =>
  id === undefined ? ANY : (id ?? NONE);

const fromValue = (value: string) =>
  value === ANY ? undefined : value === NONE ? null : value;

/** "#email", "#email or #seo", "#email and 2 more". */
function tagsLabel(names: string[], match: TagMatch): string | undefined {
  const [firstName, secondName] = names;
  if (firstName === undefined) return undefined;
  const joiner = match === "all" ? "and" : "or";
  if (secondName === undefined) return `#${firstName}`;
  if (names.length === 2) return `#${firstName} ${joiner} #${secondName}`;
  return `#${firstName} ${joiner} ${names.length - 1} more`;
}

/**
 * The library's filter bar: folder, category, tags (any or all of them) and
 * favorites only. Each change goes into the URL, so a filtered view can be
 * bookmarked, shared and reloaded, and Back undoes it.
 */
export function LibraryFilterBar({
  params,
  folders,
  categories,
  tags,
  path = "/",
}: {
  params: FilterParams;
  folders: FolderNode[];
  categories: CategoryOption[];
  tags: TagOption[];
  /** The library's page: "/", or a workspace's. */
  path?: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  // Shows each choice at once, while the filtered prompts load.
  const [current, setCurrent] = useOptimistic(params);
  const { filters } = current;
  // Where focus goes when "Clear filters" disappears.
  const firstFilter = useRef<HTMLButtonElement>(null);

  const go = (next: FilterParams) => {
    startTransition(() => {
      setCurrent(next);
      router.push(libraryHref(next, path), { scroll: false });
    });
  };
  const apply = (
    change: Partial<LibraryFilters>,
    subfolders = current.subfolders,
  ) =>
    go({ ...current, page: 1, subfolders, filters: { ...filters, ...change } });

  const flat = flatten(folders);
  const folder = flat.find((option) => option.id === filters.folder);
  const category = categories.find((option) => option.id === filters.category);
  const tagNames = filters.tags.flatMap((id) => {
    const tag = tags.find((option) => option.id === id);
    return tag ? [tag.name] : [];
  });

  return (
    <div
      role="group"
      aria-label="Filters"
      aria-busy={pending || undefined}
      className="flex flex-wrap items-center gap-2"
    >
      <DropdownMenu>
        <FilterTrigger
          ref={firstFilter}
          icon={Folder}
          label="Folder"
          value={filters.folder === null ? "No folder" : folder?.name}
          title={folder?.path}
        />
        <DropdownMenuContent className="w-64">
          <DropdownMenuRadioGroup
            value={toValue(filters.folder)}
            onValueChange={(value: string) => {
              const next = fromValue(value);
              // Keep "include subfolders" only for a folder that has some.
              const nextFolder = flat.find((option) => option.id === next);
              apply(
                { folder: next },
                current.subfolders && !!nextFolder?.hasSubfolders,
              );
            }}
          >
            <DropdownMenuRadioItem value={ANY} closeOnClick>
              Any folder
            </DropdownMenuRadioItem>
            <DropdownMenuRadioItem value={NONE} closeOnClick>
              No folder
            </DropdownMenuRadioItem>
            {flat.length > 0 ? <DropdownMenuSeparator /> : null}
            {flat.map((option) => (
              <DropdownMenuRadioItem
                key={option.id}
                value={option.id}
                closeOnClick
                aria-label={option.path}
                style={{ paddingInlineStart: `${0.375 + option.depth}rem` }}
              >
                <span className="truncate">{option.name}</span>
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
          {folder?.hasSubfolders ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuCheckboxItem
                checked={current.subfolders}
                onCheckedChange={(checked) => apply({}, checked)}
              >
                Include subfolders
              </DropdownMenuCheckboxItem>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>

      <DropdownMenu>
        <FilterTrigger
          icon={Shapes}
          label="Category"
          value={filters.category === null ? "No category" : category?.name}
        />
        <DropdownMenuContent className="w-56">
          <DropdownMenuRadioGroup
            value={toValue(filters.category)}
            onValueChange={(value: string) =>
              apply({ category: fromValue(value) })
            }
          >
            <DropdownMenuRadioItem value={ANY} closeOnClick>
              Any category
            </DropdownMenuRadioItem>
            <DropdownMenuRadioItem value={NONE} closeOnClick>
              No category
            </DropdownMenuRadioItem>
            {categories.length > 0 ? <DropdownMenuSeparator /> : null}
            {categories.map((option) => (
              <DropdownMenuRadioItem
                key={option.id}
                value={option.id}
                closeOnClick
              >
                <span
                  className={cn(
                    "size-2 shrink-0 rounded-full",
                    categoryStyle(option.color).dot,
                  )}
                  aria-hidden
                />
                <span className="truncate">{option.name}</span>
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>

      <DropdownMenu>
        <FilterTrigger
          icon={Hash}
          label="Tags"
          value={tagsLabel(tagNames, filters.match)}
        />
        <DropdownMenuContent className="w-60">
          {tags.length === 0 ? (
            <p className="px-1.5 py-1 text-sm text-muted-foreground">
              No tags yet
            </p>
          ) : (
            <>
              <DropdownMenuGroup>
                <DropdownMenuLabel>Show prompts with</DropdownMenuLabel>
                <DropdownMenuRadioGroup
                  value={filters.match}
                  onValueChange={(match: TagMatch) => apply({ match })}
                >
                  <DropdownMenuRadioItem value="any">
                    Any of these tags
                  </DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="all">
                    All of these tags
                  </DropdownMenuRadioItem>
                </DropdownMenuRadioGroup>
              </DropdownMenuGroup>
              <DropdownMenuSeparator />
              <DropdownMenuGroup>
                {tags.map((tag) => (
                  <DropdownMenuCheckboxItem
                    key={tag.id}
                    checked={filters.tags.includes(tag.id)}
                    onCheckedChange={(checked) =>
                      apply({
                        tags: checked
                          ? [...filters.tags, tag.id]
                          : filters.tags.filter((id) => id !== tag.id),
                      })
                    }
                  >
                    <span className="truncate">#{tag.name}</span>
                  </DropdownMenuCheckboxItem>
                ))}
              </DropdownMenuGroup>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      <Button
        variant={filters.favorites ? "secondary" : "outline"}
        size="sm"
        aria-pressed={filters.favorites}
        onClick={() => apply({ favorites: !filters.favorites })}
      >
        <Star
          data-icon="inline-start"
          className={cn(filters.favorites && "fill-current")}
          aria-hidden
        />
        Favorites only
      </Button>

      {hasFilters(filters) ? (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            go({ ...current, page: 1, subfolders: false, filters: NO_FILTERS });
            firstFilter.current?.focus();
          }}
        >
          <X data-icon="inline-start" aria-hidden />
          Clear filters
        </Button>
      ) : null}

      {pending ? (
        <Loader2
          className="size-4 animate-spin text-muted-foreground"
          aria-hidden
        />
      ) : null}
    </div>
  );
}

/** A filter's button: its name, or what it's set to. */
function FilterTrigger({
  ref,
  icon: Icon,
  label,
  value,
  title,
}: {
  icon: React.ComponentType<React.SVGProps<SVGSVGElement>>;
  label: string;
  value: string | undefined;
  title?: string;
  ref?: React.Ref<HTMLButtonElement>;
}) {
  return (
    <DropdownMenuTrigger
      render={
        <Button
          variant={value === undefined ? "outline" : "secondary"}
          size="sm"
        />
      }
      aria-label={value === undefined ? label : `${label}: ${value}`}
      title={title}
      ref={ref}
    >
      <Icon data-icon="inline-start" aria-hidden />
      <span className="max-w-48 truncate">{value ?? label}</span>
      <ChevronDown data-icon="inline-end" aria-hidden />
    </DropdownMenuTrigger>
  );
}
