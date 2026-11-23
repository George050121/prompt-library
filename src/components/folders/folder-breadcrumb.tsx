import { ChevronRight } from "lucide-react";
import Link from "next/link";

import type { FolderCrumb } from "@/lib/folder-tree";

/**
 * "All prompts › Work › Emails", every step a link. On a folder's own page
 * the last step is that folder: pass `current` to show it as plain text.
 */
export function FolderBreadcrumb({
  trail,
  current = false,
}: {
  /** Folders from the top level down. */
  trail: FolderCrumb[];
  /** Whether the last folder is the page being shown. */
  current?: boolean;
}) {
  return (
    <nav aria-label="Breadcrumb">
      <ol className="flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
        <li>
          <Link href="/" className="hover:text-foreground">
            All prompts
          </Link>
        </li>
        {trail.map((folder, index) => {
          const isCurrent = current && index === trail.length - 1;
          return (
            <li key={folder.id} className="flex min-w-0 items-center gap-1">
              <ChevronRight className="size-3.5 shrink-0" aria-hidden />
              {isCurrent ? (
                <span aria-current="page" className="truncate text-foreground">
                  {folder.name}
                </span>
              ) : (
                <Link
                  href={`/folders/${folder.id}`}
                  className="truncate hover:text-foreground"
                >
                  {folder.name}
                </Link>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
