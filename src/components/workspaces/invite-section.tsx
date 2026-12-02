"use client";

import { Copy, Link2, Link2Off, LoaderCircle } from "lucide-react";
import { useId, useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { copyText } from "@/lib/clipboard";
import { formatRelativeTime, pluralize } from "@/lib/format";
import {
  createInviteAction,
  revokeInvitesAction,
} from "@/lib/workspaces/actions";
import { invitePath } from "@/lib/workspaces/links";

import { ConfirmDialog } from "./confirm-dialog";
import { actionMessage, OFFLINE } from "./messages";

/**
 * For admins: makes invite links and turns them off. A new link is shown, and
 * copied, once; only a hash of it is stored, so it can't be shown again.
 */
export function InviteSection({
  workspaceId,
  invites,
  now,
}: {
  workspaceId: string;
  /** The links that work now. */
  invites: { active: number; lastExpiresAt: Date | null };
  /** When the page was made, for "expires in 6 days". */
  now: Date;
}) {
  const inputId = useId();
  const [link, setLink] = useState<string | null>(null);
  const [creating, startCreate] = useTransition();
  const [revokeOpen, setRevokeOpen] = useState(false);

  async function copy(url: string) {
    try {
      await copyText(url);
      toast.success("Invite link copied");
    } catch {
      toast.error("Couldn’t copy the link. Select it and copy it yourself.");
    }
  }

  function create() {
    startCreate(async () => {
      try {
        const result = await createInviteAction(workspaceId);
        if (!result.ok) {
          toast.error(actionMessage(result, "create a link"));
          return;
        }
        const url = new URL(
          invitePath(result.data.token),
          window.location.origin,
        ).toString();
        setLink(url);
        await copy(url);
      } catch {
        toast.error(`Couldn't create a link. ${OFFLINE}`);
      }
    });
  }

  async function revoke(): Promise<string | null> {
    try {
      const result = await revokeInvitesAction(workspaceId);
      if (!result.ok) return actionMessage(result, "turn off the links");
      setLink(null);
      toast(
        `Turned off ${pluralize(result.data.revoked, "invite link")}. Nobody new can join with ${result.data.revoked === 1 ? "it" : "them"}.`,
      );
      return null;
    } catch {
      return `Couldn't turn off the links. ${OFFLINE}`;
    }
  }

  return (
    <section aria-labelledby="invite-people" className="max-w-3xl space-y-4">
      <div className="space-y-1">
        <h2 id="invite-people" className="text-lg font-semibold">
          Invite people
        </h2>
        <p className="text-sm text-muted-foreground">
          Anyone with an invite link can join as a member after signing in with
          GitHub. Links work for 7 days.
        </p>
      </div>

      <div className="space-y-3 rounded-xl border p-4">
        {link ? (
          <div className="space-y-2">
            <label htmlFor={inputId} className="text-sm font-medium">
              New invite link
            </label>
            <div className="flex gap-2">
              <Input
                id={inputId}
                readOnly
                value={link}
                onFocus={(event) => event.currentTarget.select()}
                className="font-mono text-xs"
              />
              <Button variant="outline" onClick={() => copy(link)}>
                <Copy data-icon="inline-start" aria-hidden />
                Copy
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Send it to your teammates. It works for 7 days. It’s only shown
              now, but you can create another whenever you need one.
            </p>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Button onClick={create} disabled={creating}>
            {creating ? (
              <LoaderCircle
                data-icon="inline-start"
                className="animate-spin"
                aria-hidden
              />
            ) : (
              <Link2 data-icon="inline-start" aria-hidden />
            )}
            {creating ? "Creating link…" : "Create invite link"}
          </Button>
          <p className="text-sm text-muted-foreground">
            {invites.active === 0
              ? "No invite links work right now."
              : `${pluralize(invites.active, "invite link")} ${invites.active === 1 ? "works" : "work"} right now. ${invites.active === 1 ? "It expires" : "The last one expires"} ${formatRelativeTime(invites.lastExpiresAt ?? now, now)}.`}
          </p>
          {invites.active > 0 ? (
            <Button
              variant="outline"
              className="sm:ml-auto"
              onClick={() => setRevokeOpen(true)}
            >
              <Link2Off data-icon="inline-start" aria-hidden />
              Turn off links
            </Button>
          ) : null}
        </div>
      </div>

      <ConfirmDialog
        open={revokeOpen}
        onOpenChange={setRevokeOpen}
        title="Turn off invite links?"
        description={`Nobody new can join with ${invites.active === 1 ? "the link that works" : `the ${pluralize(invites.active, "link")} that work`} now. People who already joined stay.`}
        confirmLabel="Turn off links"
        pendingLabel="Turning off…"
        onConfirm={revoke}
      />
    </section>
  );
}
