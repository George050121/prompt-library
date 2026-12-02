"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { libraryPath, trashPath } from "@/lib/library/paths";
import { cn } from "@/lib/utils";

/** A workspace's pages, in the order its tabs show them. */
export function workspaceTabs(workspaceId: string) {
  return [
    { label: "Prompts", href: libraryPath(workspaceId) },
    { label: "Trash", href: trashPath(workspaceId) },
    {
      label: "Categories and tags",
      href: `/workspaces/${workspaceId}/categories`,
    },
    { label: "Members", href: `/workspaces/${workspaceId}/members` },
  ];
}

/**
 * Links to a workspace's pages under its name, with the open one marked.
 * Reads the URL, so it must sit inside <Suspense>.
 */
export function WorkspaceTabs({ workspaceId }: { workspaceId: string }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Workspace sections" className="-mx-1 overflow-x-auto">
      <ul className="flex w-max min-w-full gap-1 border-b px-1">
        {workspaceTabs(workspaceId).map((tab) => {
          const current = pathname === tab.href;
          return (
            <li key={tab.href}>
              <Link
                href={tab.href}
                aria-current={current ? "page" : undefined}
                className={cn(
                  "-mb-px flex h-10 items-center border-b-2 border-transparent px-3 text-sm whitespace-nowrap text-muted-foreground outline-none hover:text-foreground focus-visible:rounded-sm focus-visible:ring-3 focus-visible:ring-ring/50",
                  current && "border-primary font-medium text-foreground",
                )}
              >
                {tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
