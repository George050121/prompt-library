import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { CategoryManager } from "@/components/categories/category-manager";
import { TagManager } from "@/components/tags/tag-manager";
import { Skeleton } from "@/components/ui/skeleton";
import { listMyCategories } from "@/lib/categories/queries";
import { listMyTags } from "@/lib/tags/queries";
import { getMyWorkspace } from "@/lib/workspaces/queries";

export const metadata: Metadata = { title: "Workspace categories and tags" };

// A workspace's categories and tags, kept tidy by anyone in it, as the
// sidebar and the Tags page do for the user's own. The workspace's name and
// tabs come from the layout.
export default function WorkspaceCategoriesPage({
  params,
}: PageProps<"/workspaces/[id]/categories">) {
  return (
    <div className="flex max-w-3xl flex-col gap-8">
      {/* Reads the session and the URL, so it streams in behind a Suspense boundary. */}
      <Suspense fallback={<CategoriesSkeleton />}>
        <CategoriesAndTags params={params} />
      </Suspense>
    </div>
  );
}

async function CategoriesAndTags({
  params,
}: Pick<PageProps<"/workspaces/[id]/categories">, "params">) {
  const { id } = await params;
  if (!(await getMyWorkspace(id))) notFound();
  const [categories, tags] = await Promise.all([
    listMyCategories(id),
    listMyTags(id),
  ]);

  return (
    <>
      <section aria-labelledby="categories" className="space-y-4">
        <div className="space-y-1">
          <h2 id="categories" className="text-lg font-semibold">
            Categories
          </h2>
          <p className="text-sm text-muted-foreground">
            The workspace’s own categories, for its prompts. Click one to see
            its prompts.
          </p>
        </div>
        <CategoryManager categories={categories} workspaceId={id} />
      </section>

      <section aria-labelledby="tags" className="space-y-4">
        <div className="space-y-1">
          <h2 id="tags" className="text-lg font-semibold">
            Tags
          </h2>
          <p className="text-sm text-muted-foreground">
            Rename, merge and delete the workspace’s tags. Click one to see its
            prompts.
          </p>
        </div>
        <TagManager tags={tags} workspaceId={id} />
      </section>
    </>
  );
}

function CategoriesSkeleton() {
  return (
    <div
      className="space-y-4"
      role="status"
      aria-busy="true"
      aria-label="Loading categories and tags"
    >
      <Skeleton className="h-6 w-32" />
      <div className="divide-y rounded-xl border">
        {[0, 1, 2, 3].map((row) => (
          <div key={row} className="flex items-center gap-3 px-4 py-4">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="ml-auto h-4 w-16" />
          </div>
        ))}
      </div>
    </div>
  );
}
