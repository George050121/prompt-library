"use client";

import { Download } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLinkItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

import { ExportLink } from "./export-link";

/**
 * Downloads a folder and its subfolders, as JSON, as Markdown files, or as
 * Claude Code commands.
 */
export function ExportMenu({ folderId }: { folderId: string }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline" />}>
        <Download data-icon="inline-start" aria-hidden />
        Export
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLinkItem
          closeOnClick
          render={<ExportLink type="json" folderId={folderId} />}
        >
          JSON file
        </DropdownMenuLinkItem>
        <DropdownMenuLinkItem
          closeOnClick
          render={<ExportLink type="markdown" folderId={folderId} />}
        >
          Markdown files (.zip)
        </DropdownMenuLinkItem>
        <DropdownMenuLinkItem
          closeOnClick
          render={<ExportLink type="claude-code" folderId={folderId} />}
        >
          Claude Code commands (.zip)
        </DropdownMenuLinkItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
