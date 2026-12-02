import { Clock, Link2Off, Unlink, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { AllPromptsLink, EmptyState } from "@/components/empty-state";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { JoinButton } from "@/components/workspaces/join-button";
import { pluralize } from "@/lib/format";
import { lookupMyInvite } from "@/lib/workspaces/queries";

export const metadata: Metadata = { title: "Join a workspace" };

// Where an invite link leads. Signed-out visitors are sent to sign in first
// and come back here (see src/proxy.ts). Joining takes a click, so a link
// opened by a preview or a crawler never joins anyone.
export default function JoinPage({ params }: PageProps<"/join/[token]">) {
  return (
    <div className="flex flex-1 flex-col p-4 sm:p-6">
      {/* Reads the session, so it streams in behind a Suspense boundary. */}
      <Suspense
        fallback={
          <div
            className="flex flex-1 flex-col items-center justify-center gap-4"
            aria-busy="true"
            role="status"
            aria-label="Loading invite"
          >
            <Skeleton className="size-12 rounded-xl" />
            <Skeleton className="h-5 w-56" />
            <Skeleton className="h-9 w-36" />
          </div>
        }
      >
        <JoinContents params={params} />
      </Suspense>
    </div>
  );
}

async function JoinContents({
  params,
}: Pick<PageProps<"/join/[token]">, "params">) {
  const { token } = await params;
  const invite = await lookupMyInvite(token);

  switch (invite.status) {
    case "valid": {
      const { workspace, invitedBy } = invite;
      return (
        <EmptyState
          icon={Users}
          heading="h1"
          title={`Join “${workspace.name}”`}
          description={`${invitedBy ? `${invitedBy} invited you` : "You’re invited"} to share prompts in this workspace. It has ${pluralize(workspace.memberCount, "member")}, and you’ll join as a member.`}
        >
          <JoinButton token={token} workspaceName={workspace.name} />
        </EmptyState>
      );
    }
    case "member":
      return (
        <EmptyState
          icon={Users}
          heading="h1"
          title={`You’re already in “${invite.workspace.name}”`}
        >
          <Link
            href={`/workspaces/${invite.workspace.id}`}
            className={buttonVariants()}
          >
            <Users data-icon="inline-start" aria-hidden />
            Open workspace
          </Link>
        </EmptyState>
      );
    case "expired":
      return (
        <EmptyState
          icon={Clock}
          heading="h1"
          title="This invite link has expired"
          description={`Invite links to “${invite.workspace.name}” work for 7 days. Ask one of its admins for a new one.`}
        >
          <AllPromptsLink />
        </EmptyState>
      );
    case "revoked":
      return (
        <EmptyState
          icon={Link2Off}
          heading="h1"
          title="This invite link was turned off"
          description={`An admin of “${invite.workspace.name}” turned it off. Ask them for a new one.`}
        >
          <AllPromptsLink />
        </EmptyState>
      );
    case "invalid":
      return (
        <EmptyState
          icon={Unlink}
          heading="h1"
          title="This invite link doesn’t work"
          description="Check that you have the whole link, or ask for a new one. The workspace may also have been deleted."
        >
          <AllPromptsLink />
        </EmptyState>
      );
  }
}
