import { SidebarSectionSkeleton } from "@/components/app-shell/sidebar-section-skeleton";
import { listMyWorkspaces } from "@/lib/workspaces/queries";

import { WorkspaceList } from "./workspace-list";

/**
 * The Workspaces section of the sidebar. Reads the session, so it must sit
 * inside <Suspense>, with SidebarWorkspacesSkeleton as the fallback.
 */
export async function SidebarWorkspaces() {
  return <WorkspaceList workspaces={await listMyWorkspaces()} />;
}

export function SidebarWorkspacesSkeleton() {
  return <SidebarSectionSkeleton title="Workspaces" addLabel="New workspace" />;
}
