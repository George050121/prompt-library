"use client";

import { Download } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLinkItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { exportHref } from "@/lib/import-export/format";

/** Downloads a folder and its subfolders, as JSON or as Markdown files. */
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
          render={<a href={exportHref("json", folderId)} />}
        >
          JSON file
        </DropdownMenuLinkItem>
        <DropdownMenuLinkItem
          closeOnClick
          render={<a href={exportHref("markdown", folderId)} />}
        >
          Markdown files (.zip)
        </DropdownMenuLinkItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
