import type { ShortcutKey } from "@/lib/shortcuts";

// The actions the command palette offers besides prompts and folders: pages
// to go to, and a few things to do.

export type PaletteCommand = {
  id: string;
  label: string;
  /** Other words it's found by. */
  keywords?: string[];
  /** Its own keyboard shortcut, shown beside it. */
  keys?: ShortcutKey[];
} & (
  | { href: string; action?: never }
  | { action: "shortcuts" | "sidebar"; href?: never }
);

export const PALETTE_COMMANDS: PaletteCommand[] = [
  {
    id: "new",
    label: "New prompt",
    keywords: ["create", "add", "write"],
    href: "/prompts/new",
    keys: ["N"],
  },
  { id: "all", label: "All prompts", keywords: ["library", "home"], href: "/" },
  {
    id: "discover",
    label: "Discover",
    keywords: ["browse", "popular", "skills", "github", "catalog"],
    href: "/discover",
  },
  {
    id: "favorites",
    label: "Favorites",
    keywords: ["starred", "stars"],
    href: "/favorites",
  },
  {
    id: "unfiled",
    label: "Unfiled prompts",
    keywords: ["no", "folder"],
    href: "/unfiled",
  },
  { id: "tags", label: "Tags", keywords: ["labels"], href: "/tags" },
  {
    id: "trash",
    label: "Trash",
    keywords: ["deleted", "restore", "bin"],
    href: "/trash",
  },
  {
    id: "import",
    label: "Import prompts",
    keywords: ["upload", "paste", "markdown", "json"],
    href: "/import",
  },
  {
    id: "export",
    label: "Export your library",
    keywords: ["download", "backup", "markdown", "json"],
    href: "/settings#import-export",
  },
  {
    id: "settings",
    label: "Settings",
    keywords: ["preferences", "usage", "ai", "cost"],
    href: "/settings",
  },
  {
    id: "shortcuts",
    label: "Keyboard shortcuts",
    keywords: ["keys", "hotkeys", "help"],
    action: "shortcuts",
    keys: ["?"],
  },
  {
    id: "sidebar",
    label: "Show or hide the sidebar",
    keywords: ["toggle", "collapse", "expand"],
    action: "sidebar",
    keys: ["mod", "B"],
  },
];

const WORD = /[\p{L}\p{N}]+/gu;

/**
 * The commands for what's typed: those with a word starting with each word
 * typed, in their usual order. All of them when nothing is typed.
 */
export function filterCommands(
  query: string,
  commands: PaletteCommand[] = PALETTE_COMMANDS,
): PaletteCommand[] {
  const typed = query.toLowerCase().match(WORD) ?? [];
  if (typed.length === 0) return commands;
  return commands.filter((command) => {
    const words =
      [command.label, ...(command.keywords ?? [])]
        .join(" ")
        .toLowerCase()
        .match(WORD) ?? [];
    return typed.every((part) => words.some((word) => word.startsWith(part)));
  });
}
