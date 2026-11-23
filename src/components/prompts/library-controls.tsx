import { ChevronLeft, ChevronRight, LayoutGrid, List } from "lucide-react";
import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import { type LibraryParams, libraryHref } from "@/lib/library-params";
import { cn } from "@/lib/utils";

// Grid/list toggle and paging. Both are plain links that keep the other setting,
// so they work without client JavaScript and the URL stays shareable.

const views = [
  { value: "grid", label: "Grid", icon: LayoutGrid },
  { value: "list", label: "List", icon: List },
] as const;

export function ViewToggle({
  params,
  path,
}: {
  params: LibraryParams;
  /** The page's path, if it isn't the library: a folder's, for example. */
  path?: string;
}) {
  return (
    <div
      role="group"
      aria-label="View"
      className="inline-flex rounded-lg border p-0.5"
    >
      {views.map(({ value, label, icon: Icon }) => {
        const active = params.view === value;
        return (
          <Link
            key={value}
            href={libraryHref({ ...params, view: value }, path)}
            aria-current={active ? "true" : undefined}
            className={cn(
              buttonVariants({
                variant: active ? "secondary" : "ghost",
                size: "sm",
              }),
              "rounded-md",
            )}
          >
            <Icon data-icon="inline-start" aria-hidden />
            {label}
          </Link>
        );
      })}
    </div>
  );
}

const scopes = [
  { subfolders: false, label: "This folder" },
  { subfolders: true, label: "With subfolders" },
] as const;

/** On a folder's page: its own prompts, or its subfolders' prompts too. */
export function SubfoldersToggle({
  params,
  path,
}: {
  params: LibraryParams;
  /** The folder page's path. */
  path: string;
}) {
  return (
    <div
      role="group"
      aria-label="Prompts to show"
      className="inline-flex rounded-lg border p-0.5"
    >
      {scopes.map(({ subfolders, label }) => {
        const active = params.subfolders === subfolders;
        return (
          <Link
            key={label}
            href={libraryHref({ ...params, subfolders, page: 1 }, path)}
            aria-current={active ? "true" : undefined}
            className={cn(
              buttonVariants({
                variant: active ? "secondary" : "ghost",
                size: "sm",
              }),
              "rounded-md",
            )}
          >
            {label}
          </Link>
        );
      })}
    </div>
  );
}

export function Pagination({
  params,
  total,
  pageSize,
  path,
}: {
  params: LibraryParams;
  total: number;
  pageSize: number;
  /** The page's path, if it isn't the library: a folder's, for example. */
  path?: string;
}) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  if (totalPages <= 1) return null;

  const { page } = params;
  const linkClass = buttonVariants({ variant: "outline", size: "sm" });
  const disabledClass = cn(linkClass, "pointer-events-none opacity-50");

  return (
    <nav
      aria-label="Pagination"
      className="flex items-center justify-between gap-2"
    >
      {page > 1 ? (
        <Link
          href={libraryHref({ ...params, page: page - 1 }, path)}
          className={linkClass}
          rel="prev"
        >
          <ChevronLeft data-icon="inline-start" aria-hidden />
          Previous
        </Link>
      ) : (
        <span className={disabledClass} aria-disabled="true">
          <ChevronLeft data-icon="inline-start" aria-hidden />
          Previous
        </span>
      )}
      <span className="text-sm text-muted-foreground">
        Page {page} of {totalPages}
      </span>
      {page < totalPages ? (
        <Link
          href={libraryHref({ ...params, page: page + 1 }, path)}
          className={linkClass}
          rel="next"
        >
          Next
          <ChevronRight data-icon="inline-end" aria-hidden />
        </Link>
      ) : (
        <span className={disabledClass} aria-disabled="true">
          Next
          <ChevronRight data-icon="inline-end" aria-hidden />
        </span>
      )}
    </nav>
  );
}
