"use client";

import { Check, Copy } from "lucide-react";
import { useMemo } from "react";

import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useShortcut } from "@/hooks/use-shortcut";
import { findVariables } from "@/lib/prompts/variables";

import {
  type CopyablePrompt,
  type CopyState,
  useCopyPrompt,
} from "./use-copy-prompt";

const labels: Record<CopyState, string> = {
  idle: "Copy",
  copied: "Copied",
  failed: "Couldn't copy",
};

/**
 * Copies a prompt's text (see useCopyPrompt). Library cards and rows use the
 * small `iconOnly` button; the prompt's page shows the label, and with
 * `shortcut` the C key copies too.
 */
export function CopyButton({
  prompt,
  iconOnly = false,
  shortcut = false,
}: {
  prompt: CopyablePrompt;
  iconOnly?: boolean;
  shortcut?: boolean;
}) {
  const { copy, state, dialog } = useCopyPrompt();
  const hasVariables = useMemo(
    () => findVariables(prompt.body).length > 0,
    [prompt.body],
  );
  useShortcut("c", () => copy(prompt), shortcut);

  const Icon = state === "copied" ? Check : Copy;
  // The dialog returns focus to this button when it closes.
  const button = iconOnly ? (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`Copy “${prompt.title}”`}
            aria-haspopup={hasVariables ? "dialog" : undefined}
            onClick={() => copy(prompt)}
          />
        }
      >
        <Icon aria-hidden />
      </TooltipTrigger>
      <TooltipContent>
        {hasVariables ? "Fill in and copy" : "Copy prompt"}
      </TooltipContent>
    </Tooltip>
  ) : (
    <Button
      variant="outline"
      aria-haspopup={hasVariables ? "dialog" : undefined}
      aria-keyshortcuts={shortcut ? "C" : undefined}
      onClick={() => copy(prompt)}
    >
      <Icon data-icon="inline-start" aria-hidden />
      {state === "idle" && hasVariables ? "Copy…" : labels[state]}
    </Button>
  );

  return (
    <>
      {button}
      {dialog}
    </>
  );
}
