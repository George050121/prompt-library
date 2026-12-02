import { ChevronRight, Users } from "lucide-react";
import Link from "next/link";

import type { FolderCrumb } from "@/lib/folder-tree";
import { libraryPath } from "@/lib/library/paths";
import type { WorkspaceRef } from "@/lib/library/types";

/**
 * "All prompts › Work › Emails", every step a link, or for something in a
 * workspace, "Design team › Briefs". On a folder's own page the last step is
 * that folder: pass `current` to show it as plain text.
 */
export function FolderBreadcrumb({
  trail,
  current = false,
  workspace = null,
}: {
  /** Folders from the top level down. */
  trail: FolderCrumb[];
  /** Whether the last folder is the page being shown. */
  current?: boolean;
  /** The workspace the folders are in, or null for the user's own library. */
  workspace?: WorkspaceRef | null;
}) {
  return (
    <nav aria-label="Breadcrumb">
      <ol className="flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
        <li className="flex min-w-0 items-center">
          {workspace ? (
            <Link
              href={libraryPath(workspace.id)}
              className="inline-flex min-w-0 items-center gap-1 hover:text-foreground"
            >
              <Users className="size-3.5 shrink-0" aria-hidden />
              <span className="sr-only">Workspace: </span>
              <span className="truncate">{workspace.name}</span>
            </Link>
          ) : (
            <Link href="/" className="hover:text-foreground">
              All prompts
            </Link>
          )}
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
