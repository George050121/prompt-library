"use client";

import { Command } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useShortcutLabel } from "@/hooks/use-shortcut-label";

import { useShortcuts } from "./shortcuts-provider";

/** Opens the command palette, for anyone without the shortcut to hand. */
export function PaletteButton() {
  const { openPalette } = useShortcuts();
  const shortcut = useShortcutLabel("K");
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            aria-label="Open the command palette"
            aria-keyshortcuts="Meta+K Control+K"
            onClick={openPalette}
          />
        }
      >
        <Command aria-hidden />
      </TooltipTrigger>
      <TooltipContent>
        Command palette{shortcut ? ` (${shortcut})` : ""}
      </TooltipContent>
    </Tooltip>
  );
}
