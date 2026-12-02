import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import { InviteSection } from "@/components/workspaces/invite-section";
import { MemberList } from "@/components/workspaces/member-list";
import { WorkspaceSettings } from "@/components/workspaces/workspace-settings";
import { getMyWorkspace } from "@/lib/workspaces/queries";

export const metadata: Metadata = { title: "Workspace members" };

// A workspace's members, invite links for admins, and its settings. The
// workspace's name and tabs come from the layout.
export default function WorkspaceMembersPage({
  params,
}: PageProps<"/workspaces/[id]/members">) {
  return (
    // Reads the session, so it streams in behind a Suspense boundary.
    <Suspense fallback={<MembersSkeleton />}>
      <MembersContents params={params} />
    </Suspense>
  );
}

async function MembersContents({
  params,
}: Pick<PageProps<"/workspaces/[id]/members">, "params">) {
  const { id } = await params;
  const found = await getMyWorkspace(id);
  if (!found) notFound();
  const { workspace, userId } = found;
  const isAdmin = workspace.role === "ADMIN";
  const admins = workspace.members.filter((m) => m.role === "ADMIN").length;
  const memberCount = workspace.members.length;

  return (
    <div className="flex flex-col gap-8">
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
            Everyone here can see, change and use the workspace’s prompts.
            Admins also invite people, change roles, and rename or delete the
            workspace.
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
    </div>
  );
}

function MembersSkeleton() {
  return (
    <div
      className="flex max-w-3xl flex-col gap-8"
      aria-busy="true"
      role="status"
      aria-label="Loading members"
    >
      <Skeleton className="h-32 rounded-xl" />
      <Skeleton className="h-48 rounded-xl" />
    </div>
  );
}
