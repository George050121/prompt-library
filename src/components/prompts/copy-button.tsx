"use client";

import { Check, Copy } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { copyText } from "@/lib/clipboard";
import { recordPromptCopyAction } from "@/lib/prompts/actions";

type CopyState = "idle" | "copied" | "failed";

const labels: Record<CopyState, string> = {
  idle: "Copy",
  copied: "Copied",
  failed: "Couldn't copy",
};

// One copy toast at a time: copying again, or copying another prompt,
// replaces it instead of stacking another.
const TOAST_ID = "prompt-copy";

const shorten = (title: string, max = 60) =>
  title.length > max ? `${title.slice(0, max - 1).trimEnd()}…` : title;

/**
 * Copies a prompt's text, confirms it in a toast and counts the copy toward
 * the prompt's usage. Library cards and rows use the small `iconOnly` button;
 * the prompt's page shows the label.
 */
export function CopyButton({
  prompt,
  iconOnly = false,
}: {
  prompt: { id: string; title: string; body: string };
  iconOnly?: boolean;
}) {
  const [state, setState] = useState<CopyState>("idle");

  // Go back to the copy icon a couple of seconds after copying.
  useEffect(() => {
    if (state === "idle") return;
    const timer = setTimeout(() => setState("idle"), 2000);
    return () => clearTimeout(timer);
  }, [state]);

  async function copy() {
    try {
      await copyText(prompt.body);
    } catch {
      setState("failed");
      toast.error(
        "Couldn't copy. Your browser blocked access to the clipboard.",
        { id: TOAST_ID },
      );
      return;
    }
    setState("copied");
    toast.success(`Copied “${shorten(prompt.title)}”`, { id: TOAST_ID });
    // The text is on the clipboard by now. If counting the copy fails (say the
    // connection dropped), the copy itself still worked, so nothing is shown.
    recordPromptCopyAction(prompt.id).catch(() => {});
  }

  const Icon = state === "copied" ? Check : Copy;

  if (!iconOnly) {
    return (
      <Button variant="outline" onClick={copy}>
        <Icon data-icon="inline-start" aria-hidden />
        {labels[state]}
      </Button>
    );
  }

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`Copy “${prompt.title}”`}
            onClick={copy}
          />
        }
      >
        <Icon aria-hidden />
      </TooltipTrigger>
      <TooltipContent>Copy prompt</TooltipContent>
    </Tooltip>
  );
}
