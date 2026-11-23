"use client";

import { Check, Copy } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { copyText } from "@/lib/clipboard";
import { recordPromptCopyAction } from "@/lib/prompts/actions";
import { findVariables, type VariableValues } from "@/lib/prompts/variables";

import { FillVariablesDialog } from "./fill-variables-dialog";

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
 * the prompt's usage. A prompt with {{variables}} opens a form to fill them in
 * first. Library cards and rows use the small `iconOnly` button; the prompt's
 * page shows the label.
 */
export function CopyButton({
  prompt,
  iconOnly = false,
}: {
  prompt: { id: string; title: string; body: string };
  iconOnly?: boolean;
}) {
  const [state, setState] = useState<CopyState>("idle");
  const [filling, setFilling] = useState(false);
  const [values, setValues] = useState<VariableValues>({});
  const variables = useMemo(() => findVariables(prompt.body), [prompt.body]);
  const hasVariables = variables.length > 0;

  // Go back to the copy icon a couple of seconds after copying.
  useEffect(() => {
    if (state === "idle") return;
    const timer = setTimeout(() => setState("idle"), 2000);
    return () => clearTimeout(timer);
  }, [state]);

  async function copy(text: string) {
    try {
      await copyText(text);
    } catch {
      setState("failed");
      toast.error(
        "Couldn't copy. Your browser blocked access to the clipboard.",
        { id: TOAST_ID },
      );
      return;
    }
    setState("copied");
    setFilling(false);
    toast.success(`Copied “${shorten(prompt.title)}”`, { id: TOAST_ID });
    // The text is on the clipboard by now. If counting the copy fails (say the
    // connection dropped), the copy itself still worked, so nothing is shown.
    recordPromptCopyAction(prompt.id).catch(() => {});
  }

  function onClick() {
    if (hasVariables) setFilling(true);
    else void copy(prompt.body);
  }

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
            onClick={onClick}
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
      onClick={onClick}
    >
      <Icon data-icon="inline-start" aria-hidden />
      {state === "idle" && hasVariables ? "Copy…" : labels[state]}
    </Button>
  );

  return (
    <>
      {button}
      {hasVariables ? (
        <FillVariablesDialog
          open={filling}
          onOpenChange={setFilling}
          prompt={prompt}
          variables={variables}
          values={values}
          onValuesChange={setValues}
          onCopy={(text) => void copy(text)}
        />
      ) : null}
    </>
  );
}
