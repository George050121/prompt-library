"use client";

import { LogOut, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { startTransition, useId, useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { pluralize, shorten } from "@/lib/format";
import {
  deleteWorkspaceAction,
  leaveWorkspaceAction,
  renameWorkspaceAction,
} from "@/lib/workspaces/actions";
import { WORKSPACE_LIMITS } from "@/lib/workspaces/schemas";

import { ConfirmDialog } from "./confirm-dialog";
import { actionMessage, OFFLINE } from "./messages";

/**
 * Renaming and deleting a workspace (admins), and leaving it (everyone but
 * its last admin).
 */
export function WorkspaceSettings({
  workspace,
  isAdmin,
  isLastAdmin,
  memberCount,
}: {
  workspace: { id: string; name: string };
  isAdmin: boolean;
  /** The signed-in user is its only admin, so can't leave. */
  isLastAdmin: boolean;
  memberCount: number;
}) {
  const router = useRouter();
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const name = shorten(workspace.name);

  // After leaving or deleting, the workspace's page would be "not found":
  // move on first, then refresh the sidebar.
  function goHome() {
    startTransition(() => {
      router.replace("/");
      router.refresh();
    });
  }

  async function leave(): Promise<string | null> {
    try {
      const result = await leaveWorkspaceAction(workspace.id);
      if (!result.ok) return actionMessage(result, "leave the workspace");
      toast(`You left “${name}”.`);
      goHome();
      return null;
    } catch {
      return `Couldn't leave the workspace. ${OFFLINE}`;
    }
  }

  async function remove(): Promise<string | null> {
    try {
      const result = await deleteWorkspaceAction(workspace.id);
      if (!result.ok) return actionMessage(result, "delete the workspace");
      toast(`Deleted “${name}”.`);
      goHome();
      return null;
    } catch {
      return `Couldn't delete the workspace. ${OFFLINE}`;
    }
  }

  return (
    <section
      aria-labelledby="workspace-settings"
      className="max-w-3xl space-y-4"
    >
      <h2 id="workspace-settings" className="text-lg font-semibold">
        Workspace
      </h2>

      {isAdmin ? <RenameForm workspace={workspace} /> : null}

      <div className="flex flex-col gap-3 rounded-xl border p-4 sm:flex-row sm:items-center">
        <div className="flex-1 space-y-1">
          <h3 className="font-medium">Leave this workspace</h3>
          <p className="text-sm text-muted-foreground">
            {isLastAdmin
              ? "You’re its only admin. Make someone else an admin before you leave, or delete the workspace."
              : "You’ll lose access to it. To come back, you’ll need a new invite link."}
          </p>
        </div>
        <Button
          variant="outline"
          onClick={() => setLeaveOpen(true)}
          disabled={isLastAdmin}
        >
          <LogOut data-icon="inline-start" aria-hidden />
          Leave workspace
        </Button>
      </div>

      {isAdmin ? (
        <div className="flex flex-col gap-3 rounded-xl border border-destructive/30 p-4 sm:flex-row sm:items-center">
          <div className="flex-1 space-y-1">
            <h3 className="font-medium">Delete this workspace</h3>
            <p className="text-sm text-muted-foreground">
              It’s deleted for everyone in it, with everything shared there.
              This can’t be undone.
            </p>
          </div>
          <Button variant="destructive" onClick={() => setDeleteOpen(true)}>
            <Trash2 data-icon="inline-start" aria-hidden />
            Delete workspace
          </Button>
        </div>
      ) : null}

      <ConfirmDialog
        open={leaveOpen}
        onOpenChange={setLeaveOpen}
        title={`Leave “${name}”?`}
        description="You’ll lose access to it right away. To come back, you’ll need a new invite link."
        confirmLabel="Leave"
        pendingLabel="Leaving…"
        onConfirm={leave}
      />
      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title={`Delete “${name}”?`}
        description={
          memberCount > 1
            ? `It’s deleted for all ${pluralize(memberCount, "member")}, with everything shared there. This can’t be undone.`
            : "It’s deleted with everything in it. This can’t be undone."
        }
        confirmLabel="Delete workspace"
        pendingLabel="Deleting…"
        onConfirm={remove}
      />
    </section>
  );
}

function RenameForm({
  workspace,
}: {
  workspace: { id: string; name: string };
}) {
  const inputId = useId();
  const errorId = useId();
  const [name, setName] = useState(workspace.name);
  const [error, setError] = useState<string | null>(null);
  const [saving, startSave] = useTransition();
  const unchanged = name.trim() === workspace.name;

  function save(event: React.FormEvent) {
    event.preventDefault();
    if (unchanged) return;
    setError(null);
    startSave(async () => {
      let message: string | null = null;
      try {
        const result = await renameWorkspaceAction(workspace.id, { name });
        if (result.ok)
          toast.success(`Renamed to “${shorten(result.data.name)}”`);
        else message = actionMessage(result, "rename the workspace");
      } catch {
        message = `Couldn't rename the workspace. ${OFFLINE}`;
      }
      if (message) startTransition(() => setError(message));
    });
  }

  return (
    <form onSubmit={save} className="space-y-3 rounded-xl border p-4">
      <Field data-invalid={!!error}>
        <FieldLabel htmlFor={inputId}>Name</FieldLabel>
        <div className="flex gap-2">
          <Input
            id={inputId}
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={WORKSPACE_LIMITS.name}
            required
            autoComplete="off"
            aria-invalid={!!error}
            aria-describedby={error ? errorId : undefined}
            className="max-w-sm"
          />
          <Button
            type="submit"
            variant="outline"
            disabled={saving || unchanged}
          >
            {saving ? "Saving…" : "Save"}
          </Button>
        </div>
        <FieldError id={errorId}>{error}</FieldError>
      </Field>
    </form>
  );
}
