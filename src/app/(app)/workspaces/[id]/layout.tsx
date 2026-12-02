import { notFound } from "next/navigation";
import { Suspense } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import { WorkspaceTabs } from "@/components/workspaces/workspace-tabs";
import { pluralize } from "@/lib/format";
import { getMyWorkspace } from "@/lib/workspaces/queries";

// A workspace's pages: its prompts, its trash, its categories and tags, and
// its members. Each has the workspace's name and the tabs above it. To
// someone who isn't a member, they're all "not found".
export default function WorkspaceLayout({
  children,
  params,
}: LayoutProps<"/workspaces/[id]">) {
  return (
    <div className="flex flex-1 flex-col gap-6 p-4 sm:p-6">
      {/* Reads the session, so it streams in behind a Suspense boundary. */}
      <Suspense fallback={<WorkspaceHeaderSkeleton />}>
        <WorkspaceHeader params={params} />
      </Suspense>
      {children}
    </div>
  );
}

async function WorkspaceHeader({
  params,
}: Pick<LayoutProps<"/workspaces/[id]">, "params">) {
  const { id } = await params;
  const found = await getMyWorkspace(id);
  if (!found) notFound();
  const { workspace } = found;

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <p className="text-sm text-muted-foreground">Workspace</p>
        <h1 className="text-2xl font-semibold tracking-tight break-words">
          {workspace.name}
        </h1>
        <p className="text-sm text-muted-foreground">
          {pluralize(workspace.members.length, "member")} · You’re{" "}
          {workspace.role === "ADMIN" ? "an admin" : "a member"}
        </p>
      </div>
      <WorkspaceTabs workspaceId={workspace.id} />
    </div>
  );
}

function WorkspaceHeaderSkeleton() {
  return (
    <div
      className="space-y-4"
      aria-busy="true"
      role="status"
      aria-label="Loading workspace"
    >
      <div className="space-y-2">
        <Skeleton className="h-4 w-20" />
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-4 w-40" />
      </div>
      <Skeleton className="h-10 w-full max-w-md" />
    </div>
  );
}
