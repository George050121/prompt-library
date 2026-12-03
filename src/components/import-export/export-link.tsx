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
  onClick,
  ...props
}: { type: ExportType; folderId?: string } & Omit<
  ComponentProps<"a">,
  "href"
>) {
  const href = exportHref(type, folderId);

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
    void downloadExport(href, FALLBACK_NAMES[type]).then((result) => {
      if (!result.ok) {
        toast.error(result.message, { id });
        return;
      }
      const description = NEXT_STEPS[type];
      toast.success(`Downloaded ${result.fileName}`, {
        id,
        ...(description && { description, duration: 10_000 }),
      });
    });
  }

  return <a href={href} onClick={handleClick} {...props} />;
}
