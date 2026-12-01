import { Folder } from "lucide-react";
import Link from "next/link";

import type { FolderNode } from "@/lib/folder-tree";
import { pluralize } from "@/lib/format";

/** "3 prompts · 2 folders", counting only what's directly inside. */
export function folderSummary(folder: FolderNode): string {
  const parts = [
    folder.promptCount > 0 && pluralize(folder.promptCount, "prompt"),
    folder.children.length > 0 && pluralize(folder.children.length, "folder"),
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(" · ") : "Empty";
}

/** A folder's subfolders, shown above its prompts on the folder's page. */
export function SubfolderList({ folders }: { folders: FolderNode[] }) {
  // One list per page, so a fixed ID will do.
  const headingId = "subfolders-heading";
  return (
    <section aria-labelledby={headingId} className="@container space-y-2">
      <h2 id={headingId} className="text-sm font-medium text-muted-foreground">
        Folders
      </h2>
      <ul className="grid gap-2 @lg:grid-cols-2 @4xl:grid-cols-3">
        {folders.map((folder) => (
          <li key={folder.id}>
            <Link
              href={`/folders/${folder.id}`}
              className="flex items-center gap-3 rounded-xl border bg-card p-3 transition-colors outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted">
                <Folder className="size-4 text-muted-foreground" aria-hidden />
              </span>
              <span className="min-w-0">
                <span className="block truncate font-medium">
                  {folder.name}
                </span>
                <span className="block text-xs text-muted-foreground">
                  {folderSummary(folder)}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
