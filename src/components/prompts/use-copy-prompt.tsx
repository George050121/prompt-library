"use client";

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { copyText } from "@/lib/clipboard";
import { shorten } from "@/lib/format";
import { recordPromptCopyAction } from "@/lib/prompts/actions";
import { findVariables, type VariableValues } from "@/lib/prompts/variables";

import { FillVariablesDialog } from "./fill-variables-dialog";

export type CopyState = "idle" | "copied" | "failed";

export type CopyablePrompt = { id: string; title: string; body: string };

// One copy toast at a time: copying again, or copying another prompt,
// replaces it instead of stacking another.
const TOAST_ID = "prompt-copy";

/**
 * Copying prompts: copies the text, confirms it in a toast and counts the copy
 * toward the prompt's usage. A prompt with {{variables}} opens a form to fill
 * them in first; render `dialog` for it. Values typed in the form are kept for
 * the next time the same prompt is copied.
 */
export function useCopyPrompt() {
  const [state, setState] = useState<CopyState>("idle");
  // The prompt the form is for. Kept after it closes, for the closing animation.
  const [filling, setFilling] = useState<CopyablePrompt | null>(null);
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState<Record<string, VariableValues>>({});
  const variables = useMemo(
    () => (filling ? findVariables(filling.body) : []),
    [filling],
  );

  // Go back to the copy icon a couple of seconds after copying.
  useEffect(() => {
    if (state === "idle") return;
    const timer = setTimeout(() => setState("idle"), 2000);
    return () => clearTimeout(timer);
  }, [state]);

  async function write(prompt: CopyablePrompt, text: string) {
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
    setOpen(false);
    toast.success(`Copied “${shorten(prompt.title)}”`, { id: TOAST_ID });
    // The text is on the clipboard by now. If counting the copy fails (say the
    // connection dropped), the copy itself still worked, so nothing is shown.
    recordPromptCopyAction(prompt.id).catch(() => {});
  }

  /** Copies a prompt, or opens the form to fill in its variables. */
  function copy(prompt: CopyablePrompt) {
    if (findVariables(prompt.body).length > 0) {
      setFilling(prompt);
      setOpen(true);
    } else {
      void write(prompt, prompt.body);
    }
  }

  const dialog = filling ? (
    <FillVariablesDialog
      open={open}
      onOpenChange={setOpen}
      prompt={filling}
      variables={variables}
      values={values[filling.id] ?? {}}
      onValuesChange={(next) =>
        setValues((all) => ({ ...all, [filling.id]: next }))
      }
      onCopy={(text) => void write(filling, text)}
    />
  ) : null;

  return { copy, state, dialog };
}
