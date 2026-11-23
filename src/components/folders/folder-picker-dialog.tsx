"use client";

import { Folder, Inbox, Search } from "lucide-react";
import {
  startTransition,
  useEffect,
  useId,
  useState,
  useTransition,
} from "react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { FolderOption } from "@/lib/folder-tree";
import { cn } from "@/lib/utils";

/** Where something can go: a folder, or null for no folder. */
export type Destination = { id: string | null; label: string; hint?: string };

/**
 * Picks a folder to move something to: prompts, or a folder. Typing filters
 * the folders by their path; the arrow keys and Enter choose one, as does a
 * click. The first choice is "no folder" (`root`). Where the thing already is
 * can't be chosen.
 */
export function FolderPickerDialog({
  open,
  onOpenChange,
  title,
  description,
  root,
  folders,
  current,
  onChoose,
  onChosen,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  /** The "no folder" choice, such as Unfiled or Top level. */
  root: { label: string; hint: string };
  /** The folders to offer, with their paths, in tree order. */
  folders: FolderOption[];
  /** Where it is now, which can't be chosen. Undefined if anywhere can. */
  current: string | null | undefined;
  /** Moves it. Resolves to an error message, or null once it's done. */
  onChoose: (destination: Destination) => Promise<string | null>;
  /** Called once it's moved, inside a transition. */
  onChosen?: (folderId: string | null) => void;
}) {
  const ids = useId();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [moving, startMove] = useTransition();

  const isCurrent = (destination: Destination) => destination.id === current;
  const destinations: Destination[] = [
    { id: null, ...root },
    ...folders.map((folder) => ({ id: folder.id, label: folder.path })),
  ];
  const search = query.trim().toLowerCase();
  const shown = search
    ? destinations.filter((destination) =>
        `${destination.label} ${destination.hint ?? ""}`
          .toLowerCase()
          .includes(search),
      )
    : destinations;
  // The highlighted folder. It skips the current one, which can't be chosen.
  const highlighted =
    shown[active] && !isCurrent(shown[active])
      ? active
      : Math.max(
          0,
          shown.findIndex((destination) => !isCurrent(destination)),
        );
  const optionId = (index: number) => `${ids}-option-${index}`;

  // Keep the highlighted folder in view as the arrow keys move through them.
  useEffect(() => {
    document
      .getElementById(`${ids}-option-${highlighted}`)
      ?.scrollIntoView?.({ block: "nearest" });
  }, [ids, highlighted]);

  function reset() {
    setQuery("");
    setActive(0);
    setError(null);
  }

  function changeOpen(next: boolean) {
    if (moving) return;
    onOpenChange(next);
    if (!next) reset();
  }

  function step(by: 1 | -1) {
    if (shown.length === 0) return;
    let index = highlighted;
    for (let tries = 0; tries < shown.length; tries++) {
      index = (index + by + shown.length) % shown.length;
      const destination = shown[index];
      if (destination && !isCurrent(destination)) break;
    }
    setActive(index);
  }

  function choose(destination: Destination | undefined) {
    if (!destination || moving || isCurrent(destination)) return;
    setError(null);
    startMove(async () => {
      const message = await onChoose(destination);
      // Updates after an await need their own transition to stay part of this one.
      startTransition(() => {
        if (message) {
          setError(message);
          return;
        }
        onOpenChange(false);
        reset();
        onChosen?.(destination.id);
      });
    });
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogContent className="gap-3 sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            role="combobox"
            aria-label="Search folders"
            aria-expanded="true"
            aria-controls={`${ids}-list`}
            aria-autocomplete="list"
            aria-activedescendant={
              shown[highlighted] ? optionId(highlighted) : undefined
            }
            placeholder="Search folders"
            value={query}
            autoComplete="off"
            className="pl-8"
            onChange={(event) => {
              setQuery(event.target.value);
              setActive(0);
            }}
            onKeyDown={(event) => {
              if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                event.preventDefault();
                step(event.key === "ArrowDown" ? 1 : -1);
              } else if (event.key === "Enter") {
                event.preventDefault();
                choose(shown[highlighted]);
              }
            }}
          />
        </div>

        <ul
          id={`${ids}-list`}
          role="listbox"
          aria-label="Folders"
          aria-busy={moving || undefined}
          className="-mx-1 max-h-72 overflow-y-auto px-1"
        >
          {shown.map((destination, index) => {
            const here = isCurrent(destination);
            const Icon = destination.id === null ? Inbox : Folder;
            return (
              <li
                key={destination.id ?? "root"}
                id={optionId(index)}
                role="option"
                aria-selected={index === highlighted}
                aria-disabled={here || moving || undefined}
                onMouseMove={() => {
                  if (!here) setActive(index);
                }}
                onClick={() => choose(destination)}
                className={cn(
                  "flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm",
                  index === highlighted && !here && "bg-accent",
                  here && "cursor-default text-muted-foreground",
                )}
              >
                <Icon
                  className="size-4 shrink-0 text-muted-foreground"
                  aria-hidden
                />
                <span className="min-w-0 flex-1 truncate">
                  {destination.label}
                </span>
                {here ? (
                  <span className="shrink-0 text-xs">Current</span>
                ) : destination.hint ? (
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {destination.hint}
                  </span>
                ) : null}
              </li>
            );
          })}
        </ul>
        {shown.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            No folders match “{query.trim()}”.
          </p>
        ) : null}

        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
