"use client";

import { LoaderCircle, UserPlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { startTransition, useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { shorten } from "@/lib/format";
import { joinWorkspaceAction } from "@/lib/workspaces/actions";

import { actionMessage, OFFLINE } from "./messages";

/** Joins the workspace an invite link is for, then opens it. */
export function JoinButton({
  token,
  workspaceName,
}: {
  token: string;
  workspaceName: string;
}) {
  const router = useRouter();
  const [joining, startJoin] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function join() {
    setError(null);
    startJoin(async () => {
      try {
        const result = await joinWorkspaceAction(token);
        if (!result.ok) {
          const message = actionMessage(result, "join");
          startTransition(() => setError(message));
          return;
        }
        toast.success(`You joined “${shorten(workspaceName)}”`);
        router.push(`/workspaces/${result.data.workspaceId}`);
      } catch {
        startTransition(() => setError(`Couldn't join. ${OFFLINE}`));
      }
    });
  }

  return (
    <div className="flex flex-col items-center gap-2">
      <Button onClick={join} disabled={joining}>
        {joining ? (
          <LoaderCircle
            data-icon="inline-start"
            className="animate-spin"
            aria-hidden
          />
        ) : (
          <UserPlus data-icon="inline-start" aria-hidden />
        )}
        {joining ? "Joining…" : "Join workspace"}
      </Button>
      {error ? (
        <p role="alert" className="max-w-sm text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
