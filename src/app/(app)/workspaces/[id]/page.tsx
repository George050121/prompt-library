import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import { InviteSection } from "@/components/workspaces/invite-section";
import { MemberList } from "@/components/workspaces/member-list";
import { WorkspaceSettings } from "@/components/workspaces/workspace-settings";
import { pluralize } from "@/lib/format";
import { getMyWorkspace } from "@/lib/workspaces/queries";

export const metadata: Metadata = { title: "Workspace" };

// A workspace's page: its members, invite links for admins, and settings.
// To someone who isn't a member, it's "not found".
export default function WorkspacePage({
  params,
}: PageProps<"/workspaces/[id]">) {
  return (
    <div className="flex flex-1 flex-col gap-8 p-4 sm:p-6">
      {/* Reads the session, so it streams in behind a Suspense boundary. */}
      <Suspense fallback={<WorkspaceSkeleton />}>
        <WorkspaceContents params={params} />
      </Suspense>
    </div>
  );
}

async function WorkspaceContents({
  params,
}: Pick<PageProps<"/workspaces/[id]">, "params">) {
  const { id } = await params;
  const found = await getMyWorkspace(id);
  if (!found) notFound();
  const { workspace, userId } = found;
  const isAdmin = workspace.role === "ADMIN";
  const admins = workspace.members.filter((m) => m.role === "ADMIN").length;
  const memberCount = workspace.members.length;

  return (
    <>
      <div className="space-y-1">
        <p className="text-sm text-muted-foreground">Workspace</p>
        <h1 className="text-2xl font-semibold tracking-tight break-words">
          {workspace.name}
        </h1>
        <p className="text-sm text-muted-foreground">
          {pluralize(memberCount, "member")} · You’re{" "}
          {isAdmin ? "an admin" : "a member"}
        </p>
      </div>

      {workspace.invites ? (
        <InviteSection
          workspaceId={workspace.id}
          invites={workspace.invites}
          now={new Date()}
        />
      ) : null}

      <section aria-labelledby="members" className="max-w-3xl space-y-4">
        <div className="space-y-1">
          <h2 id="members" className="text-lg font-semibold">
            Members
          </h2>
          <p className="text-sm text-muted-foreground">
            Admins invite people, change roles, and rename or delete the
            workspace. Members can see everything in it.
          </p>
        </div>
        <MemberList
          workspaceId={workspace.id}
          workspaceName={workspace.name}
          members={workspace.members}
          currentUserId={userId}
          isAdmin={isAdmin}
        />
      </section>

      <WorkspaceSettings
        workspace={{ id: workspace.id, name: workspace.name }}
        isAdmin={isAdmin}
        isLastAdmin={isAdmin && admins === 1}
        memberCount={memberCount}
      />
    </>
  );
}

function WorkspaceSkeleton() {
  return (
    <div
      className="flex max-w-3xl flex-col gap-8"
      aria-busy="true"
      role="status"
      aria-label="Loading workspace"
    >
      <div className="space-y-2">
        <Skeleton className="h-4 w-20" />
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-4 w-40" />
      </div>
      <Skeleton className="h-32 rounded-xl" />
      <Skeleton className="h-48 rounded-xl" />
    </div>
  );
}
