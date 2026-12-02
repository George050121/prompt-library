import { cookies } from "next/headers";

import { SidebarSectionSkeleton } from "@/components/app-shell/sidebar-section-skeleton";
import {
  OPEN_FOLDERS_COOKIE,
  parseOpenFolders,
} from "@/lib/folders/open-folders";
import { countMyUnfiledPrompts, getMyFolderTree } from "@/lib/folders/queries";
import { getMyLibraries } from "@/lib/library/queries";

import { FolderTree } from "./folder-tree";

/**
 * The Folders section of the sidebar, with the folders that were open last
 * time already open, and the number of prompts in no folder. Reads the
 * session and a cookie, so it must sit inside <Suspense>, with
 * SidebarFoldersSkeleton as the fallback.
 */
export async function SidebarFolders() {
  const [tree, unfiledCount, libraries, cookieStore] = await Promise.all([
    getMyFolderTree(),
    countMyUnfiledPrompts(),
    getMyLibraries(),
    cookies(),
  ]);
  return (
    <FolderTree
      tree={tree}
      unfiledCount={unfiledCount}
      libraries={libraries}
      initialOpen={parseOpenFolders(
        cookieStore.get(OPEN_FOLDERS_COOKIE)?.value,
      )}
    />
  );
}

export function SidebarFoldersSkeleton() {
  return <SidebarSectionSkeleton title="Folders" addLabel="New folder" />;
}
