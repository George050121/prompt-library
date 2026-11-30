"use client";

import type { ComponentProps, MouseEvent } from "react";
import { toast } from "sonner";

import { downloadExport } from "@/lib/import-export/download";
import { exportHref, type ExportType } from "@/lib/import-export/format";

const fallbackName = (type: ExportType) =>
  type === "json" ? "prompt-library.json" : "prompt-library.zip";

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
    void downloadExport(href, fallbackName(type)).then((result) => {
      if (result.ok) toast.success(`Downloaded ${result.fileName}`, { id });
      else toast.error(result.message, { id });
    });
  }

  return <a href={href} onClick={handleClick} {...props} />;
}
