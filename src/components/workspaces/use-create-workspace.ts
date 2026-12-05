"use client";

import { useRouter } from "next/navigation";
import { startTransition, useCallback } from "react";
import { toast } from "sonner";

import { shorten } from "@/lib/format";
import { createWorkspaceAction } from "@/lib/workspaces/actions";

import { actionMessage, OFFLINE } from "./messages";

/**
 * Makes a workspace with the signed-in user as its admin, then opens its
 * Members page, where the invite link is. For the sidebar's "New workspace"
 * and the Get started guide. The function it returns resolves to an error
 * message, or null once the workspace is made; `onCreated` runs just before
 * the Members page opens.
 */
export function useCreateWorkspace() {
  const router = useRouter();
  return useCallback(
    async (name: string, onCreated?: () => void): Promise<string | null> => {
      try {
        const result = await createWorkspaceAction({ name });
        if (!result.ok) return actionMessage(result, "create the workspace");
        toast.success(`Created “${shorten(result.data.name)}”`);
        startTransition(() => {
          onCreated?.();
          router.push(`/workspaces/${result.data.id}/members`);
        });
        return null;
      } catch {
        return `Couldn't create the workspace. ${OFFLINE}`;
      }
    },
    [router],
  );
}
