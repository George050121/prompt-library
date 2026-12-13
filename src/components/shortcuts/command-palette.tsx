"use client";

import { cn } from "cn";
import {
  Compass,
  Download,
  FileText,
  Folder,
  Inbox,
  Keyboard,
  Library,
  Loader2,
  type LucideIcon,
  PanelLeft,
  Plus,
  Search,
  Settings,
  Star,
  Tag,
  Trash2,
  Upload,
  Users,
} from "lucide-react";
import { useEffect, useId, useState } from "react";

import { searchHref } from "@/components/app-shell/search-box";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { ShortcutKeys } from "@/components/ui/kbd";
import { filterCommands, type PaletteCommand } from "@/lib/palette/commands";
import type {
  PaletteFolder,
  PalettePrompt,
  PaletteResults,
} from "@/lib/palette/types";
import { normalizeSearch } from "@/lib/search";

// The command palette (⌘K / Ctrl+K): type to find a prompt, a folder or an
// action. Enter opens the highlighted one; ⌘/Ctrl+Enter copies a prompt.

type Item =
  | { kind: "prompt"; key: string; prompt: PalettePrompt }
  | { kind: "folder"; key: string; folder: PaletteFolder }
  | { kind: "search"; key: string; search: string }
  | { kind: "command"; key: string; command: PaletteCommand };

const commandIcons: Record<string, LucideIcon> = {
  new: Plus,
  all: Library,
  discover: Compass,
  favorites: Star,
  unfiled: Inbox,
  tags: Tag,
  trash: Trash2,
  import: Upload,
  export: Download,
  settings: Settings,
  shortcuts: Keyboard,
  sidebar: PanelLeft,
};

/** How long typing pauses before searching. */
const SEARCH_DELAY_MS = 150;

export function CommandPalette({
  open,
  onOpenChange,
  onNavigate,
  onCopy,
  onAction,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onNavigate: (href: string) => void;
  onCopy: (prompt: PalettePrompt) => void;
  onAction: (action: "shortcuts" | "sidebar") => void;
}) {
  const id = useId();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  // The latest answer, and the search it's for. It stays shown while the
  // next search runs, so the list doesn't flicker.
  const [results, setResults] = useState<{
    query: string;
    data: PaletteResults;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const search = normalizeSearch(query) ?? "";

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const timer = window.setTimeout(
      async () => {
        try {
          const response = await fetch(
            `/api/palette?q=${encodeURIComponent(search)}`,
            { signal: controller.signal },
          );
          const data: unknown = await response.json().catch(() => null);
          if (!response.ok) {
            const message = (data as { message?: unknown } | null)?.message;
            setError(
              typeof message === "string" ? message : "Couldn’t search.",
            );
            return;
          }
          setResults({ query: search, data: data as PaletteResults });
          setError(null);
        } catch {
          if (controller.signal.aborted) return;
          setError("Couldn’t search. Check your connection.");
        }
      },
      search ? SEARCH_DELAY_MS : 0,
    );
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [open, search]);

  const searching = results?.query !== search && error === null;
  const prompts = results?.data.prompts ?? [];
  const folders = results?.data.folders ?? [];
  const commands = filterCommands(search);
  // Typing the start of words in an action's name, such as "sett" or
  // "short", puts the actions first. Otherwise prompts come first.
  const actionsFirst =
    search !== "" &&
    filterCommands(
      search,
      commands.map((command) => ({ ...command, keywords: [] })),
    ).length > 0;
  const searchItem: Item = { kind: "search", key: "search", search };
  const groups: { title: string; items: Item[] }[] = [
    {
      title: search ? "Prompts" : "Recent prompts",
      items: prompts.map((prompt) => ({
        kind: "prompt" as const,
        key: `prompt-${prompt.id}`,
        prompt,
      })),
    },
    {
      title: "Folders",
      items: folders.map((folder) => ({
        kind: "folder" as const,
        key: `folder-${folder.id}`,
        folder,
      })),
    },
    {
      title: "Actions",
      items: [
        ...(search && !actionsFirst ? [searchItem] : []),
        ...commands.map((command) => ({
          kind: "command" as const,
          key: `command-${command.id}`,
          command,
        })),
        ...(search && actionsFirst ? [searchItem] : []),
      ],
    },
  ]
    .sort((a, b) =>
      actionsFirst
        ? Number(b.title === "Actions") - Number(a.title === "Actions")
        : 0,
    )
    .filter((group) => group.items.length > 0);
  const items = groups.flatMap((group) => group.items);
  const activeIndex = Math.min(active, items.length - 1);
  const current = items[activeIndex];
  const optionId = (index: number) => `${id}-option-${index}`;

  // Keep the highlighted result in view.
  useEffect(() => {
    document
      .getElementById(`${id}-option-${activeIndex}`)
      ?.scrollIntoView({ block: "nearest" });
  }, [id, activeIndex]);

  function run(item: Item | undefined, copy = false) {
    if (!item) return;
    switch (item.kind) {
      case "prompt":
        if (copy) onCopy(item.prompt);
        else onNavigate(`/prompts/${item.prompt.id}`);
        return;
      case "folder":
        onNavigate(`/folders/${item.folder.id}`);
        return;
      case "search":
        onNavigate(searchHref(item.search));
        return;
      case "command":
        if (item.command.action) onAction(item.command.action);
        else onNavigate(item.command.href);
    }
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    const count = items.length;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (count === 0) return;
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((activeIndex + step + count) % count);
    } else if (event.key === "Enter") {
      event.preventDefault();
      run(current, event.metaKey || event.ctrlKey);
    }
  }

  let index = -1;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="top-[12vh] translate-y-0 gap-0 overflow-hidden p-0 sm:max-w-xl"
      >
        <DialogTitle className="sr-only">Command palette</DialogTitle>
        <DialogDescription className="sr-only">
          Find a prompt, a folder or an action. Use the up and down arrows to
          move, Enter to open, and Command or Control with Enter to copy a
          prompt.
        </DialogDescription>
        <div className="flex items-center gap-2 border-b px-3">
          {searching ? (
            <Loader2
              className="size-4 shrink-0 animate-spin text-muted-foreground"
              aria-hidden
            />
          ) : (
            <Search
              className="size-4 shrink-0 text-muted-foreground"
              aria-hidden
            />
          )}
          <input
            role="combobox"
            aria-expanded
            aria-controls={`${id}-list`}
            aria-activedescendant={current ? optionId(activeIndex) : undefined}
            aria-autocomplete="list"
            aria-label="Search prompts, folders and actions"
            placeholder="Search prompts, folders and actions…"
            autoComplete="off"
            spellCheck={false}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActive(0);
            }}
            onKeyDown={onKeyDown}
            className="h-12 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground md:text-sm"
          />
        </div>

        {error ? (
          <p role="alert" className="px-5 pt-3 text-sm text-destructive">
            {error}
          </p>
        ) : search && !searching && prompts.length + folders.length === 0 ? (
          <p role="status" className="px-5 pt-3 text-sm text-muted-foreground">
            No prompts or folders match “{search}”.
          </p>
        ) : null}
        <div
          id={`${id}-list`}
          role="listbox"
          aria-label="Results"
          className="max-h-[min(24rem,60dvh)] overflow-y-auto p-2"
        >
          {groups.map((group, groupIndex) => (
            <div
              key={group.title}
              role="group"
              aria-labelledby={`${id}-group-${groupIndex}`}
              className="pb-1"
            >
              <div
                id={`${id}-group-${groupIndex}`}
                className="px-2 pt-2 pb-1 text-xs font-medium text-muted-foreground"
              >
                {group.title}
              </div>
              {group.items.map((item) => {
                index++;
                const position = index;
                const selected = position === activeIndex;
                return (
                  <div
                    key={item.key}
                    id={optionId(position)}
                    role="option"
                    aria-selected={selected}
                    onMouseMove={() => {
                      if (!selected) setActive(position);
                    }}
                    onClick={(event) =>
                      run(item, event.metaKey || event.ctrlKey)
                    }
                    className={cn(
                      "flex cursor-pointer items-center gap-3 rounded-md px-2 py-2 text-sm",
                      selected && "bg-accent text-accent-foreground",
                    )}
                  >
                    <ItemRow item={item} />
                  </div>
                );
              })}
            </div>
          ))}
        </div>

        <div className="flex items-center justify-between gap-2 border-t px-3 py-2 text-xs text-muted-foreground">
          <span className="hidden items-center gap-1.5 sm:inline-flex">
            <ShortcutKeys keys={["↑", "↓"]} /> to move
          </span>
          <div className="ml-auto flex items-center gap-1">
            {current?.kind === "prompt" ? (
              <Button
                variant="ghost"
                size="xs"
                onClick={() => run(current, true)}
              >
                Copy <ShortcutKeys keys={["mod", "Enter"]} />
              </Button>
            ) : null}
            {current ? (
              <Button variant="ghost" size="xs" onClick={() => run(current)}>
                {current.kind === "command" && current.command.action
                  ? "Run"
                  : "Open"}{" "}
                <ShortcutKeys keys={["Enter"]} />
              </Button>
            ) : null}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function ItemRow({ item }: { item: Item }) {
  switch (item.kind) {
    case "prompt":
      return (
        <>
          <FileText
            className="size-4 shrink-0 text-muted-foreground"
            aria-hidden
          />
          <span className="min-w-0 flex-1 truncate">{item.prompt.title}</span>
          <Place
            workspace={item.prompt.workspace}
            folder={item.prompt.folder}
          />
        </>
      );
    case "folder":
      return (
        <>
          <Folder
            className="size-4 shrink-0 text-muted-foreground"
            aria-hidden
          />
          <span className="min-w-0 flex-1 truncate">{item.folder.path}</span>
          <Place workspace={item.folder.workspace} folder={null} />
        </>
      );
    case "search":
      return (
        <>
          <Search
            className="size-4 shrink-0 text-muted-foreground"
            aria-hidden
          />
          <span className="min-w-0 flex-1 truncate">
            Search the library for “{item.search}”
          </span>
        </>
      );
    case "command": {
      const Icon = commandIcons[item.command.id] ?? FileText;
      return (
        <>
          <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          <span className="min-w-0 flex-1 truncate">{item.command.label}</span>
          {item.command.keys ? (
            <ShortcutKeys keys={item.command.keys} className="shrink-0" />
          ) : null}
        </>
      );
    }
  }
}

/**
 * Where a result is, after it: its workspace, if it's shared, and its
 * folder: "Design team · Emails".
 */
function Place({
  workspace,
  folder,
}: {
  workspace: string | null;
  folder: string | null;
}) {
  if (!workspace && !folder) return null;
  return (
    <span className="flex max-w-[45%] shrink-0 items-center gap-1 text-xs text-muted-foreground">
      {workspace ? <Users className="size-3 shrink-0" aria-hidden /> : null}
      <span className="truncate">
        {[workspace, folder].filter(Boolean).join(" · ")}
      </span>
    </span>
  );
}
