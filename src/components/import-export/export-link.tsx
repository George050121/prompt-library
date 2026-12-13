"use client";

import type { ComponentProps, MouseEvent } from "react";
import { toast } from "sonner";

import { downloadExport } from "@/lib/import-export/download";
import { exportHref, type ExportType } from "@/lib/import-export/format";

const FALLBACK_NAMES: Record<ExportType, string> = {
  json: "prompt-library.json",
  markdown: "prompt-library.zip",
  "claude-code": "prompt-library-claude-code.zip",
};

/** What to do with a downloaded export, where that isn't obvious. */
const NEXT_STEPS: Partial<Record<ExportType, string>> = {
  "claude-code":
    "Unzip it at the top of a repository. In Claude Code there, each prompt runs as a /command.",
};

/**
 * A link that downloads an export, with a message while it's prepared and
 * once it's saved or has failed. Before the page's code loads, and with a
 * modifier key held, it's a plain link to the file.
 */
export function ExportLink({
  type,
  folderId,
  ...props
}: { type: ExportType; folderId?: string } & Omit<
  ComponentProps<"a">,
  "href"
>) {
  return (
    <DownloadLink
      href={exportHref(type, folderId)}
      fallbackName={FALLBACK_NAMES[type]}
      nextStep={NEXT_STEPS[type]}
      {...props}
    />
  );
}

/**
 * A link that downloads the file at `href` the way ExportLink does. The
 * route answers a problem with a short plain-text message, which is shown.
 */
export function DownloadLink({
  href,
  fallbackName,
  nextStep,
  onClick,
  ...props
}: {
  href: string;
  /** The file's name if the route doesn't give one. */
  fallbackName: string;
  /** What to do with the file once it's saved, shown with the message. */
  nextStep?: string;
} & ComponentProps<"a">) {
  function handleClick(event: MouseEvent<HTMLAnchorElement>) {
    onClick?.(event);
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }
    event.preventDefault();
    const id = toast.loading("Preparing your export…");
    void downloadExport(href, fallbackName).then((result) => {
      if (!result.ok) {
        toast.error(result.message, { id });
        return;
      }
      toast.success(`Downloaded ${result.fileName}`, {
        id,
        ...(nextStep && { description: nextStep, duration: 10_000 }),
      });
    });
  }

  return <a href={href} onClick={handleClick} {...props} />;
}
