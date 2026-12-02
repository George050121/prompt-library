import { cookies } from "next/headers";

import { SidebarSectionSkeleton } from "@/components/app-shell/sidebar-section-skeleton";
import {
  OPEN_FOLDERS_COOKIE,
  parseOpenFolders,
} from "@/lib/folders/open-folders";
import { countMyUnfiledPrompts, getMyFolderTree } from "@/lib/folders/queries";
import { getMyLibraries } from "@/lib/library/queries";
import { listMyWorkspaces } from "@/lib/workspaces/queries";

import { WorkspaceList } from "./workspace-list";

/**
 * The Workspaces section of the sidebar, each workspace with its folders.
 * Reads the session and a cookie, so it must sit inside <Suspense>, with
 * SidebarWorkspacesSkeleton as the fallback.
 */
export async function SidebarWorkspaces() {
  const [summaries, libraries, cookieStore] = await Promise.all([
    listMyWorkspaces(),
    getMyLibraries(),
    cookies(),
  ]);
  const workspaces = await Promise.all(
    summaries.map(async (workspace) => {
      const [tree, unfiledCount] = await Promise.all([
        getMyFolderTree(workspace.id),
        countMyUnfiledPrompts(workspace.id),
      ]);
      return { ...workspace, tree, unfiledCount };
    }),
  );
  return (
    <WorkspaceList
      workspaces={workspaces}
      libraries={libraries}
      initialOpen={parseOpenFolders(
        cookieStore.get(OPEN_FOLDERS_COOKIE)?.value,
      )}
    />
  );
}

export function SidebarWorkspacesSkeleton() {
  return <SidebarSectionSkeleton title="Workspaces" addLabel="New workspace" />;
}
