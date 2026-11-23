import { SidebarSectionSkeleton } from "@/components/app-shell/sidebar-section-skeleton";
import { listMyTags } from "@/lib/tags/queries";

import { TagLinks } from "./tag-links";

/**
 * The Tags section of the sidebar. Reads the session, so it must sit inside
 * <Suspense>, with SidebarTagsSkeleton as the fallback.
 */
export async function SidebarTags() {
  return <TagLinks tags={await listMyTags()} />;
}

export function SidebarTagsSkeleton() {
  return <SidebarSectionSkeleton title="Tags" addLabel="Manage tags" />;
}
