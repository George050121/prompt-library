"use client";

import {
  MoreHorizontal,
  ShieldCheck,
  ShieldOff,
  UserMinus,
} from "lucide-react";
import { startTransition, useState } from "react";
import { toast } from "sonner";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { shorten } from "@/lib/format";
import {
  removeMemberAction,
  setMemberRoleAction,
} from "@/lib/workspaces/actions";
import { ROLE_LABELS } from "@/lib/workspaces/schemas";
import type { WorkspaceMemberDTO } from "@/lib/workspaces/service";

import { ConfirmDialog } from "./confirm-dialog";
import { actionMessage, OFFLINE } from "./messages";

const UNNAMED = "Unnamed member";

function initials(name: string | null) {
  if (!name) return "?";
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join("");
}

/**
 * A workspace's members with their roles. Admins get a menu on each row to
 * change someone's role or remove them; on their own row, to step down.
 */
export function MemberList({
  workspaceId,
  workspaceName,
  members,
  currentUserId,
  isAdmin,
}: {
  workspaceId: string;
  workspaceName: string;
  members: WorkspaceMemberDTO[];
  currentUserId: string;
  isAdmin: boolean;
}) {
  const [removing, setRemoving] = useState<WorkspaceMemberDTO | null>(null);
  const [removeOpen, setRemoveOpen] = useState(false);

  function setRole(member: WorkspaceMemberDTO, role: "ADMIN" | "MEMBER") {
    const name = shorten(member.name ?? UNNAMED);
    startTransition(async () => {
      try {
        const result = await setMemberRoleAction(
          workspaceId,
          member.userId,
          role,
        );
        if (!result.ok) {
          toast.error(actionMessage(result, "change their role"));
          return;
        }
        toast.success(
          member.userId === currentUserId
            ? "You’re a member now, not an admin."
            : role === "ADMIN"
              ? `${name} is an admin now.`
              : `${name} is a member now, not an admin.`,
        );
      } catch {
        toast.error(`Couldn't change their role. ${OFFLINE}`);
      }
    });
  }

  async function remove(member: WorkspaceMemberDTO): Promise<string | null> {
    try {
      const result = await removeMemberAction(workspaceId, member.userId);
      if (!result.ok) return actionMessage(result, "remove them");
      toast(`Removed ${shorten(member.name ?? UNNAMED)}.`);
      return null;
    } catch {
      return `Couldn't remove them. ${OFFLINE}`;
    }
  }

  return (
    <>
      <ul className="divide-y rounded-xl border">
        {members.map((member) => {
          const isYou = member.userId === currentUserId;
          const name = member.name ?? UNNAMED;
          return (
            <li
              key={member.userId}
              className="flex min-w-0 items-center gap-3 px-4 py-3"
            >
              <Avatar>
                {member.image ? (
                  <AvatarImage src={member.image} alt="" />
                ) : null}
                <AvatarFallback>{initials(member.name)}</AvatarFallback>
              </Avatar>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">
                  {name}
                  {isYou ? (
                    <span className="font-normal text-muted-foreground">
                      {" "}
                      (you)
                    </span>
                  ) : null}
                </p>
              </div>
              <Badge
                variant={member.role === "ADMIN" ? "secondary" : "outline"}
              >
                {ROLE_LABELS[member.role]}
              </Badge>
              {isAdmin ? (
                <DropdownMenu>
                  <DropdownMenuTrigger
                    render={
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`More for ${isYou ? "you" : shorten(name)}`}
                      />
                    }
                  >
                    <MoreHorizontal aria-hidden />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-52">
                    {member.role === "MEMBER" ? (
                      <DropdownMenuItem
                        onClick={() => setRole(member, "ADMIN")}
                      >
                        <ShieldCheck />
                        Make admin
                      </DropdownMenuItem>
                    ) : (
                      <DropdownMenuItem
                        onClick={() => setRole(member, "MEMBER")}
                      >
                        <ShieldOff />
                        {isYou ? "Step down to member" : "Make member"}
                      </DropdownMenuItem>
                    )}
                    {isYou ? null : (
                      <>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          variant="destructive"
                          onClick={() => {
                            setRemoving(member);
                            setRemoveOpen(true);
                          }}
                        >
                          <UserMinus />
                          Remove from workspace
                        </DropdownMenuItem>
                      </>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : null}
            </li>
          );
        })}
      </ul>

      {removing ? (
        <ConfirmDialog
          open={removeOpen}
          onOpenChange={setRemoveOpen}
          title={`Remove ${shorten(removing.name ?? UNNAMED)}?`}
          description={`They’ll lose access to “${shorten(workspaceName)}” right away. You can invite them again later.`}
          confirmLabel="Remove"
          pendingLabel="Removing…"
          onConfirm={() => remove(removing)}
        />
      ) : null}
    </>
  );
}
