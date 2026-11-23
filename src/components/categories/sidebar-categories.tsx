import { SidebarSectionSkeleton } from "@/components/app-shell/sidebar-section-skeleton";
import { listMyCategories } from "@/lib/categories/queries";

import { CategoryList } from "./category-list";

/**
 * The Categories section of the sidebar. Reads the session, so it must sit
 * inside <Suspense>, with SidebarCategoriesSkeleton as the fallback.
 */
export async function SidebarCategories() {
  return <CategoryList categories={await listMyCategories()} />;
}

export function SidebarCategoriesSkeleton() {
  return <SidebarSectionSkeleton title="Categories" addLabel="New category" />;
}
