"use client";

import { LoaderCircle, X } from "lucide-react";
import { useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { hideGetStartedAction } from "@/lib/get-started/actions";

/** Hides the Get started guide. The user menu brings it back. */
export function HideGuideButton() {
  const [hiding, startTransition] = useTransition();

  function hide() {
    startTransition(async () => {
      try {
        await hideGetStartedAction();
        toast.success(
          "Hid the guide. To see it again, choose Get started guide in your user menu.",
        );
      } catch {
        toast.error(
          "Couldn’t hide the guide. Check your connection and try again.",
        );
      }
    });
  }

  return (
    <Button variant="ghost" size="sm" onClick={hide} disabled={hiding}>
      {hiding ? (
        <LoaderCircle
          data-icon="inline-start"
          className="animate-spin"
          aria-hidden
        />
      ) : (
        <X data-icon="inline-start" aria-hidden />
      )}
      Hide guide
    </Button>
  );
}
