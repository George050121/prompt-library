import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { TrashList, TrashSkeleton } from "@/components/prompts/trash-list";
import { TRASH_DAYS } from "@/lib/prompts/trash";
import { getMyWorkspace } from "@/lib/workspaces/queries";

export const metadata: Metadata = { title: "Workspace trash" };

// A workspace's trash, which everyone in it sees and can restore from. The
// workspace's name and tabs come from the layout.
export default function WorkspaceTrashPage({
  params,
}: PageProps<"/workspaces/[id]/trash">) {
  return (
    <section aria-labelledby="trash" className="flex flex-col gap-4">
      <div className="space-y-1">
        <h2 id="trash" className="text-lg font-semibold">
          Trash
        </h2>
        <p className="text-sm text-muted-foreground">
          Prompts deleted from this workspace stay here for {TRASH_DAYS} days,
          then they&rsquo;re deleted for good. Anyone in the workspace can
          restore them.
        </p>
      </div>
      {/* Reads the session and the URL, so it streams in behind a Suspense boundary. */}
      <Suspense fallback={<TrashSkeleton />}>
        <WorkspaceTrash params={params} />
      </Suspense>
    </section>
  );
}

async function WorkspaceTrash({
  params,
}: Pick<PageProps<"/workspaces/[id]/trash">, "params">) {
  const { id } = await params;
  if (!(await getMyWorkspace(id))) notFound();
  return <TrashList workspaceId={id} />;
}
