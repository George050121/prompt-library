"use client";

import { FolderInput, MoreHorizontal, Pencil } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLinkItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { FolderOption } from "@/lib/folder-tree";
import type { PromptDTO } from "@/lib/prompts/service";

import { MoveToFolderDialog } from "./move-to-folder-dialog";

/** The "…" menu on a prompt in the library grid and list. */
export function PromptItemMenu({
  prompt,
  folders,
}: {
  prompt: Pick<PromptDTO, "id" | "title" | "folder">;
  folders: FolderOption[];
}) {
  const [moving, setMoving] = useState(false);

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`More for “${prompt.title}”`}
            />
          }
        >
          <MoreHorizontal aria-hidden />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-44">
          <DropdownMenuItem onClick={() => setMoving(true)}>
            <FolderInput />
            Move to…
          </DropdownMenuItem>
          <DropdownMenuLinkItem
            closeOnClick
            href={`/prompts/${prompt.id}/edit`}
          >
            <Pencil />
            Edit
          </DropdownMenuLinkItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <MoveToFolderDialog
        open={moving}
        onOpenChange={setMoving}
        prompts={[
          {
            id: prompt.id,
            title: prompt.title,
            folderId: prompt.folder?.id ?? null,
          },
        ]}
        folders={folders}
      />
    </>
  );
}
