import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { LibrarySkeleton } from "@/components/prompts/library-skeleton";
import { LibraryView } from "@/components/prompts/library-view";
import { getMyWorkspace } from "@/lib/workspaces/queries";

export const metadata: Metadata = { title: "Workspace" };

// A workspace's prompts, with the same search, filters and sorting as the
// user's own library. The workspace's name and tabs come from the layout.
export default function WorkspacePromptsPage({
  params,
  searchParams,
}: PageProps<"/workspaces/[id]">) {
  return (
    <section aria-label="Prompts" className="flex flex-col gap-6">
      {/* Reads the session and the URL, so it streams in behind a Suspense boundary. */}
      <Suspense fallback={<LibrarySkeleton />}>
        <WorkspacePrompts params={params} searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

async function WorkspacePrompts({
  params,
  searchParams,
}: PageProps<"/workspaces/[id]">) {
  const { id } = await params;
  const found = await getMyWorkspace(id);
  if (!found) notFound();
  const { workspace } = found;
  return (
    <LibraryView
      searchParams={searchParams}
      workspace={{ id: workspace.id, name: workspace.name }}
    />
  );
}
