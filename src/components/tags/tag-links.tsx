"use client";

import { Hash, Settings2 } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import {
  SidebarGroup,
  SidebarGroupAction,
  SidebarGroupContent,
  SidebarGroupLabel,
  useSidebar,
} from "@/components/ui/sidebar";
import { pluralize } from "@/lib/format";
import type { TagWithCount } from "@/lib/tags/service";

/** How many tags the sidebar shows; the rest are on the tags page. */
export const SIDEBAR_TAGS = 10;

const rowClass =
  "flex min-h-8 min-w-0 items-center gap-2 rounded-md px-2 text-sm text-sidebar-foreground outline-hidden hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring aria-[current=page]:bg-sidebar-accent aria-[current=page]:font-medium aria-[current=page]:text-sidebar-accent-foreground";

/**
 * The Tags section of the sidebar: the most used tags, each linking to its
 * prompts, and the way to the tags page for the rest and to tidy them.
 */
export function TagLinks({ tags }: { tags: TagWithCount[] }) {
  const pathname = usePathname();
  const { setOpenMobile } = useSidebar();
  const close = () => setOpenMobile(false);
  const shown = [...tags]
    .sort(
      (a, b) => b.promptCount - a.promptCount || a.name.localeCompare(b.name),
    )
    .slice(0, SIDEBAR_TAGS);

  return (
    <SidebarGroup className="group-data-[collapsible=icon]:hidden">
      <SidebarGroupLabel>Tags</SidebarGroupLabel>
      <SidebarGroupAction
        title="Manage tags"
        render={<Link href="/tags" onClick={close} />}
      >
        <Settings2 />
        <span className="sr-only">Manage tags</span>
      </SidebarGroupAction>
      <SidebarGroupContent>
        {tags.length === 0 ? (
          <p className="px-2 py-1 text-xs text-sidebar-foreground/60">
            No tags yet
          </p>
        ) : (
          <nav aria-label="Tags">
            <ul className="flex flex-col gap-px">
              {shown.map((tag) => {
                const href = `/tags/${tag.id}`;
                return (
                  <li key={tag.id}>
                    <Link
                      href={href}
                      aria-current={pathname === href ? "page" : undefined}
                      aria-label={`#${tag.name}, ${pluralize(tag.promptCount, "prompt")}`}
                      onClick={close}
                      className={rowClass}
                    >
                      <Hash
                        className="size-3.5 shrink-0 text-sidebar-foreground/60"
                        aria-hidden
                      />
                      <span className="truncate">{tag.name}</span>
                      <span
                        className="ml-auto pl-1 text-xs text-sidebar-foreground/60 tabular-nums"
                        aria-hidden
                      >
                        {tag.promptCount}
                      </span>
                    </Link>
                  </li>
                );
              })}
              {tags.length > shown.length ? (
                <li>
                  <Link
                    href="/tags"
                    aria-current={pathname === "/tags" ? "page" : undefined}
                    onClick={close}
                    className={`${rowClass} text-sidebar-foreground/70`}
                  >
                    All {tags.length} tags
                  </Link>
                </li>
              ) : null}
            </ul>
          </nav>
        )}
      </SidebarGroupContent>
    </SidebarGroup>
  );
}
