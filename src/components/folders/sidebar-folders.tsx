import { Plus } from "lucide-react";
import { cookies } from "next/headers";

import {
  SidebarGroup,
  SidebarGroupAction,
  SidebarGroupContent,
  SidebarGroupLabel,
} from "@/components/ui/sidebar";
import { Skeleton } from "@/components/ui/skeleton";
import {
  OPEN_FOLDERS_COOKIE,
  parseOpenFolders,
} from "@/lib/folders/open-folders";
import { countMyUnfiledPrompts, getMyFolderTree } from "@/lib/folders/queries";

import { FolderTree } from "./folder-tree";

/**
 * The Folders section of the sidebar, with the folders that were open last
 * time already open, and the number of prompts in no folder. Reads the session and a cookie, so it must sit inside
 * <Suspense>, with SidebarFoldersSkeleton as the fallback.
 */
export async function SidebarFolders() {
  const [tree, unfiledCount, cookieStore] = await Promise.all([
    getMyFolderTree(),
    countMyUnfiledPrompts(),
    cookies(),
  ]);
  return (
    <FolderTree
      tree={tree}
      unfiledCount={unfiledCount}
      initialOpen={parseOpenFolders(
        cookieStore.get(OPEN_FOLDERS_COOKIE)?.value,
      )}
    />
  );
}

export function SidebarFoldersSkeleton() {
  return (
    <SidebarGroup
      className="group-data-[collapsible=icon]:hidden"
      aria-busy="true"
      aria-label="Loading folders"
    >
      <SidebarGroupLabel>Folders</SidebarGroupLabel>
      <SidebarGroupAction title="New folder" disabled>
        <Plus />
        <span className="sr-only">New folder</span>
      </SidebarGroupAction>
      <SidebarGroupContent>
        {/* Fixed widths: shadcn's SidebarMenuSkeleton picks a random one, which
            Next.js won't put in the prerendered page. */}
        {["w-3/5", "w-4/5", "w-1/2"].map((width) => (
          <div key={width} className="flex h-8 items-center gap-2 px-2">
            <Skeleton className="size-4 rounded-md" />
            <Skeleton className={`h-4 ${width}`} />
          </div>
        ))}
      </SidebarGroupContent>
    </SidebarGroup>
  );
}
