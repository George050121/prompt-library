"use client";

import { Folder, Inbox, Search } from "lucide-react";
import {
  Fragment,
  startTransition,
  useEffect,
  useId,
  useRef,
  useState,
  useTransition,
} from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { ShareNotice } from "@/lib/library/share-notice";
import type { LibraryChoice } from "@/lib/library/types";
import { pluralize } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * Where something can go: a folder in a library, or a library's "no folder"
 * choice (`folderId` null), such as Unfiled.
 */
export type Destination = {
  /** The library's workspace, or null for the user's own. */
  workspaceId: string | null;
  folderId: string | null;
  /** The folder's path, or the "no folder" choice's name. */
  label: string;
  hint?: string;
};

/** A place, for saying where something is now. */
export type Place = { workspaceId: string | null; folderId: string | null };

const samePlace = (a: Place, b: Place) =>
  a.workspaceId === b.workspaceId && a.folderId === b.folderId;

const keyOf = (place: Place) =>
  `${place.workspaceId ?? "own"}:${place.folderId ?? "root"}`;

/**
 * Picks a place to move something to: prompts, or a folder. It lists each
 * library the user can move things to, their own first and then their
 * workspaces, each with its "no folder" choice (`root`) and its folders.
 * Typing filters them by path and library; the arrow keys and Enter choose
 * one, as does a click. Where the thing already is can't be chosen.
 *
 * A move to another library can ask first (`confirm`), saying who will be
 * able to see it there; the move happens once that's confirmed.
 */
export function FolderPickerDialog({
  open,
  onOpenChange,
  title,
  description,
  libraries,
  root,
  current,
  excluded,
  confirm,
  onChoose,
  onChosen,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  /** The libraries to offer, the user's own first. */
  libraries: LibraryChoice[];
  /** A library's "no folder" choice, such as Unfiled or Top level. */
  root: (library: LibraryChoice) => { label: string; hint: string };
  /** Where it is now, which can't be chosen. Undefined if anywhere can. */
  current: Place | undefined;
  /** Folders that aren't offered, such as a folder being moved and its subfolders. */
  excluded?: ReadonlySet<string>;
  /** What to ask before moving there, or null to move right away. */
  confirm?: (
    destination: Destination,
    library: LibraryChoice,
  ) => ShareNotice | null;
  /** Moves it. Resolves to an error message, or null once it's done. */
  onChoose: (destination: Destination) => Promise<string | null>;
  /** Called once it's moved, inside a transition. */
  onChosen?: (destination: Destination) => void;
}) {
  const ids = useId();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<{
    destination: Destination;
    notice: ShareNotice;
  } | null>(null);
  const [moving, startMove] = useTransition();
  const searchInput = useRef<HTMLInputElement>(null);

  const grouped = libraries.length > 1;
  const isCurrent = (destination: Destination) =>
    current !== undefined && samePlace(destination, current);
  const libraryOf = (destination: Destination) =>
    libraries.find(
      (library) => library.workspaceId === destination.workspaceId,
    )!;
  const destinations: Destination[] = libraries.flatMap((library) => [
    { workspaceId: library.workspaceId, folderId: null, ...root(library) },
    ...library.folders
      .filter((folder) => !excluded?.has(folder.id))
      .map((folder) => ({
        workspaceId: library.workspaceId,
        folderId: folder.id,
        label: folder.path,
      })),
  ]);
  const search = query.trim().toLowerCase();
  const shown = search
    ? destinations.filter((destination) =>
        [
          destination.label,
          destination.hint ?? "",
          grouped ? libraryOf(destination).name : "",
        ]
          .join(" ")
          .toLowerCase()
          .includes(search),
      )
    : destinations;
  // The highlighted place. It skips the current one, which can't be chosen.
  const highlighted =
    shown[active] && !isCurrent(shown[active])
      ? active
      : Math.max(
          0,
          shown.findIndex((destination) => !isCurrent(destination)),
        );
  const optionId = (index: number) => `${ids}-option-${index}`;

  // Keep the highlighted place in view as the arrow keys move through them.
  useEffect(() => {
    document
      .getElementById(`${ids}-option-${highlighted}`)
      ?.scrollIntoView?.({ block: "nearest" });
  }, [ids, highlighted]);

  function reset() {
    setQuery("");
    setActive(0);
    setError(null);
    setConfirming(null);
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

  function move(destination: Destination) {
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
        onChosen?.(destination);
      });
    });
  }

  function choose(destination: Destination | undefined) {
    if (!destination || moving || isCurrent(destination)) return;
    const notice = confirm?.(destination, libraryOf(destination)) ?? null;
    if (notice) {
      setError(null);
      setConfirming({ destination, notice });
      return;
    }
    move(destination);
  }

  function back() {
    setConfirming(null);
    setError(null);
    // Back where the choice was made, once the list is shown again.
    requestAnimationFrame(() => searchInput.current?.focus());
  }

  const errorMessage = error ? (
    <p role="alert" className="text-sm text-destructive">
      {error}
    </p>
  ) : null;

  if (confirming) {
    return (
      <Dialog open={open} onOpenChange={changeOpen}>
        <DialogContent className="gap-4 sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{confirming.notice.title}</DialogTitle>
            <DialogDescription>
              {confirming.notice.description}
            </DialogDescription>
          </DialogHeader>
          {errorMessage}
          <DialogFooter>
            <Button variant="outline" onClick={back} disabled={moving}>
              Back
            </Button>
            <Button
              autoFocus
              onClick={() => move(confirming.destination)}
              disabled={moving}
            >
              {moving ? "Moving…" : confirming.notice.action}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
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
            ref={searchInput}
            role="combobox"
            aria-label="Search folders"
            aria-expanded="true"
            aria-controls={`${ids}-list`}
            aria-autocomplete="list"
            aria-activedescendant={
              shown[highlighted] ? optionId(highlighted) : undefined
            }
            placeholder={
              grouped ? "Search folders and workspaces" : "Search folders"
            }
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

        <div
          id={`${ids}-list`}
          role="listbox"
          aria-label="Folders"
          aria-busy={moving || undefined}
          className="-mx-1 max-h-72 overflow-y-auto px-1"
        >
          {groups(shown).map(({ workspaceId, items }) => {
            const options = items.map(({ destination, index }) => (
              <Option
                key={keyOf(destination)}
                id={optionId(index)}
                destination={destination}
                highlighted={index === highlighted}
                here={isCurrent(destination)}
                moving={moving}
                onHover={() => setActive(index)}
                onChoose={() => choose(destination)}
              />
            ));
            if (!grouped) return <Fragment key="all">{options}</Fragment>;
            const library = libraries.find(
              (choice) => choice.workspaceId === workspaceId,
            )!;
            const members =
              library.workspaceId === null
                ? null
                : pluralize(library.memberCount, "member");
            return (
              <div
                key={workspaceId ?? "own"}
                role="group"
                aria-label={
                  members ? `${library.name}, ${members}` : library.name
                }
                className="pb-1"
              >
                {/* The group's label says this to screen readers. */}
                <div
                  aria-hidden
                  className="flex items-baseline justify-between gap-2 px-2 pt-2 pb-1 text-xs font-medium text-muted-foreground"
                >
                  <span className="truncate">{library.name}</span>
                  {members ? (
                    <span className="shrink-0 font-normal">{members}</span>
                  ) : null}
                </div>
                {options}
              </div>
            );
          })}
        </div>
        {shown.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            No folders match “{query.trim()}”.
          </p>
        ) : null}

        {errorMessage}
      </DialogContent>
    </Dialog>
  );
}

/** The shown places by library, in order, each with its place in the list. */
function groups(shown: Destination[]) {
  const result: {
    workspaceId: string | null;
    items: { destination: Destination; index: number }[];
  }[] = [];
  shown.forEach((destination, index) => {
    const last = result.at(-1);
    if (last && last.workspaceId === destination.workspaceId) {
      last.items.push({ destination, index });
    } else {
      result.push({
        workspaceId: destination.workspaceId,
        items: [{ destination, index }],
      });
    }
  });
  return result;
}

function Option({
  id,
  destination,
  highlighted,
  here,
  moving,
  onHover,
  onChoose,
}: {
  id: string;
  destination: Destination;
  highlighted: boolean;
  here: boolean;
  moving: boolean;
  onHover: () => void;
  onChoose: () => void;
}) {
  const Icon = destination.folderId === null ? Inbox : Folder;
  return (
    <div
      id={id}
      role="option"
      aria-selected={highlighted}
      aria-disabled={here || moving || undefined}
      onMouseMove={() => {
        if (!here) onHover();
      }}
      onClick={onChoose}
      className={cn(
        "flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm",
        highlighted && !here && "bg-accent",
        here && "cursor-default text-muted-foreground",
      )}
    >
      <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      <span className="min-w-0 flex-1 truncate">{destination.label}</span>
      {here ? (
        <span className="shrink-0 text-xs">Current</span>
      ) : destination.hint ? (
        <span className="shrink-0 text-xs text-muted-foreground">
          {destination.hint}
        </span>
      ) : null}
    </div>
  );
}
