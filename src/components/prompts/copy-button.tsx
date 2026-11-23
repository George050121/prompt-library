"use client";

import { Check, Copy } from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { copyText } from "@/lib/clipboard";

type CopyState = "idle" | "copied" | "failed";

const labels: Record<CopyState, string> = {
  idle: "Copy",
  copied: "Copied",
  failed: "Couldn't copy",
};

const announcements: Record<CopyState, string> = {
  idle: "",
  copied: "Prompt copied to the clipboard.",
  failed: "Couldn't copy. Your browser blocked access to the clipboard.",
};

/**
 * Copies the prompt text and says so on the button for a moment. A toast and
 * usage counting come with PRO-13.
 */
export function CopyButton({ text }: { text: string }) {
  const [state, setState] = useState<CopyState>("idle");

  // Go back to "Copy" a couple of seconds after copying.
  useEffect(() => {
    if (state === "idle") return;
    const timer = setTimeout(() => setState("idle"), 2000);
    return () => clearTimeout(timer);
  }, [state]);

  async function copy() {
    try {
      await copyText(text);
      setState("copied");
    } catch {
      setState("failed");
    }
  }

  return (
    <>
      <Button variant="outline" onClick={copy}>
        {state === "copied" ? (
          <Check data-icon="inline-start" aria-hidden />
        ) : (
          <Copy data-icon="inline-start" aria-hidden />
        )}
        {labels[state]}
      </Button>
      <span role="status" className="sr-only">
        {announcements[state]}
      </span>
    </>
  );
}
