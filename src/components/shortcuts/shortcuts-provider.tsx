"use client";

import { useRouter } from "next/navigation";
import { createContext, use, useEffect, useState } from "react";

import { useCopyPrompt } from "@/components/prompts/use-copy-prompt";
import { useSidebar } from "@/components/ui/sidebar";
import { confirmLeave } from "@/lib/leave-guard";
import { newPromptPath, workspaceIdFrom } from "@/lib/library/paths";
import { isKey, isModKey, isPlainKeyPress, isPopupOpen } from "@/lib/shortcuts";

import { CommandPalette } from "./command-palette";
import { ShortcutsHelp } from "./shortcuts-help";

// The shortcuts that work on every page (⌘K, N and ?), the command palette and
// the list of shortcuts. "/" lives in the search box, and C and E on a
// prompt's page.

type Shortcuts = { openPalette: () => void; openShortcuts: () => void };

const ShortcutsContext = createContext<Shortcuts | null>(null);

/** Opens the command palette or the list of shortcuts, from a button. */
export function useShortcuts(): Shortcuts {
  const shortcuts = use(ShortcutsContext);
  if (!shortcuts) throw new Error("useShortcuts needs a ShortcutsProvider.");
  return shortcuts;
}

/** Whether `href` is the page that's open, so going there does nothing. */
function isCurrentPage(href: string): boolean {
  const url = new URL(href, window.location.href);
  return (
    url.pathname === window.location.pathname &&
    url.search === window.location.search &&
    !url.hash
  );
}

export function ShortcutsProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { toggleSidebar } = useSidebar();
  const { copy, dialog } = useCopyPrompt();
  const [paletteOpen, setPaletteOpen] = useState(false);
  // A new palette each time it opens, so it starts with an empty search.
  const [paletteKey, setPaletteKey] = useState(0);
  const [helpOpen, setHelpOpen] = useState(false);

  function openPalette() {
    setPaletteKey((key) => key + 1);
    setPaletteOpen(true);
  }

  /** Goes to a page, asking first if the editor has unsaved changes. */
  function navigate(href: string): boolean {
    if (isCurrentPage(href)) return true;
    if (!confirmLeave()) return false;
    router.push(href);
    return true;
  }

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented) return;
      if (isModKey(event, "k")) {
        event.preventDefault();
        if (paletteOpen) setPaletteOpen(false);
        // Not on top of another dialog.
        else if (!isPopupOpen()) openPalette();
        return;
      }
      if (!isPlainKeyPress(event)) return;
      if (isKey(event, "n")) {
        event.preventDefault();
        // In a workspace, a prompt there.
        navigate(newPromptPath(workspaceIdFrom(window.location.pathname)));
      } else if (isKey(event, "?")) {
        event.preventDefault();
        setHelpOpen(true);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  return (
    <ShortcutsContext
      value={{ openPalette, openShortcuts: () => setHelpOpen(true) }}
    >
      {children}
      <CommandPalette
        key={paletteKey}
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        onNavigate={(href) => {
          if (navigate(href)) setPaletteOpen(false);
        }}
        onCopy={(prompt) => {
          setPaletteOpen(false);
          copy(prompt);
        }}
        onAction={(action) => {
          setPaletteOpen(false);
          if (action === "shortcuts") setHelpOpen(true);
          else toggleSidebar();
        }}
      />
      <ShortcutsHelp open={helpOpen} onOpenChange={setHelpOpen} />
      {dialog}
    </ShortcutsContext>
  );
}
