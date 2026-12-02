"use client";

import { Plus, Users } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { startTransition, useState } from "react";
import { toast } from "sonner";

import { InlineNameInput } from "@/components/inline-name-input";
import {
  SidebarGroup,
  SidebarGroupAction,
  SidebarGroupContent,
  SidebarGroupLabel,
  useSidebar,
} from "@/components/ui/sidebar";
import { shorten } from "@/lib/format";
import { createWorkspaceAction } from "@/lib/workspaces/actions";
import { WORKSPACE_LIMITS } from "@/lib/workspaces/schemas";
import type { WorkspaceSummary } from "@/lib/workspaces/service";

import { actionMessage, OFFLINE } from "./messages";

const rowClass =
  "flex min-h-8 items-center gap-2 rounded-md px-2 text-sm text-sidebar-foreground outline-hidden hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring aria-[current=page]:bg-sidebar-accent aria-[current=page]:font-medium aria-[current=page]:text-sidebar-accent-foreground";

/** The workspace whose page is open, from a path such as /workspaces/abc. */
function workspaceIdFrom(pathname: string | null): string | null {
  const match = pathname?.match(/^\/workspaces\/([^/]+)/);
  return match?.[1] ? decodeURIComponent(match[1]) : null;
}

/**
 * The signed-in user's workspaces in the sidebar, each a link to its page.
 * "New workspace" makes one, with the user as its admin, and opens it.
 */
export function WorkspaceList({
  workspaces,
}: {
  workspaces: WorkspaceSummary[];
}) {
  const router = useRouter();
  const { setOpenMobile } = useSidebar();
  const activeId = workspaceIdFrom(usePathname());
  const [creating, setCreating] = useState(false);

  async function create(name: string): Promise<string | null> {
    try {
      const result = await createWorkspaceAction({ name });
      if (!result.ok) return actionMessage(result, "create the workspace");
      toast.success(`Created “${shorten(result.data.name)}”`);
      startTransition(() => {
        setCreating(false);
        setOpenMobile(false);
        router.push(`/workspaces/${result.data.id}`);
      });
      return null;
    } catch {
      return `Couldn't create the workspace. ${OFFLINE}`;
    }
  }

  return (
    <SidebarGroup className="group-data-[collapsible=icon]:hidden">
      <SidebarGroupLabel>Workspaces</SidebarGroupLabel>
      <SidebarGroupAction
        title="New workspace"
        onClick={() => setCreating(true)}
      >
        <Plus />
        <span className="sr-only">New workspace</span>
      </SidebarGroupAction>
      <SidebarGroupContent>
        {workspaces.length === 0 && !creating ? (
          <p className="px-2 py-1 text-xs text-sidebar-foreground/60">
            Share prompts with your team
          </p>
        ) : (
          <nav aria-label="Workspaces">
            <ul className="flex flex-col gap-px">
              {workspaces.map((workspace) => (
                <li key={workspace.id}>
                  <Link
                    href={`/workspaces/${workspace.id}`}
                    aria-current={
                      activeId === workspace.id ? "page" : undefined
                    }
                    onClick={() => setOpenMobile(false)}
                    className={rowClass}
                  >
                    <Users
                      className="size-4 shrink-0 text-sidebar-foreground/70"
                      aria-hidden
                    />
                    <span className="truncate">{workspace.name}</span>
                  </Link>
                </li>
              ))}
              {creating ? (
                <li className="flex items-start gap-2 pr-1 pl-2">
                  <Users
                    className="mt-2.5 size-4 shrink-0 text-sidebar-foreground/70"
                    aria-hidden
                  />
                  <InlineNameInput
                    label="Name for the new workspace"
                    maxLength={WORKSPACE_LIMITS.name}
                    onSubmit={create}
                    onCancel={() => setCreating(false)}
                  />
                </li>
              ) : null}
            </ul>
          </nav>
        )}
      </SidebarGroupContent>
    </SidebarGroup>
  );
}
