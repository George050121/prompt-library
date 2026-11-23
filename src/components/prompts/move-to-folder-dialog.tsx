"use client";

import { Folder, Inbox, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import {
  startTransition,
  useEffect,
  useId,
  useState,
  useTransition,
} from "react";
import { toast } from "sonner";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { FolderOption } from "@/lib/folder-tree";
import { pluralize, shorten } from "@/lib/format";
import { movePromptsAction } from "@/lib/prompts/actions";
import { cn } from "@/lib/utils";

const OFFLINE = "Check your connection and try again.";

/** A prompt to move, with the folder it's in now (null for none). */
export type MovablePrompt = {
  id: string;
  title: string;
  folderId: string | null;
};

/** Where prompts can go: a folder, or null for no folder ("Unfiled"). */
type Destination = { id: string | null; label: string; hint?: string };

const UNFILED: Destination = {
  id: null,
  label: "Unfiled",
  hint: "Not in any folder",
};

/** "Moved “Follow-up email” to “Work / Emails”." */
export function movedMessage(
  prompts: MovablePrompt[],
  count: number,
  destination: Destination,
): string {
  const what =
    prompts.length === 1 && prompts[0]
      ? `“${shorten(prompts[0].title)}”`
      : pluralize(count, "prompt");
  const where =
    destination.id === null ? "Unfiled" : `“${shorten(destination.label)}”`;
  return `Moved ${what} to ${where}.`;
}

/**
 * Picks a folder to move one or more prompts to. Typing filters the folders by
 * their path; the arrow keys and Enter choose one, as does a click. The folder
 * the prompts are already in can't be chosen.
 */
export function MoveToFolderDialog({
  open,
  onOpenChange,
  prompts,
  folders,
  onMoved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  prompts: MovablePrompt[];
  /** The user's folders with their paths, in tree order. */
  folders: FolderOption[];
  /** Called once the prompts have moved, inside a transition. */
  onMoved?: (folderId: string | null) => void;
}) {
  const router = useRouter();
  const ids = useId();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [moving, startMove] = useTransition();

  // Where the prompts are now, if they're all in the same place.
  const first = prompts[0];
  const current =
    first && prompts.every((prompt) => prompt.folderId === first.folderId)
      ? first.folderId
      : undefined;
  const isCurrent = (destination: Destination) => destination.id === current;

  const destinations: Destination[] = [
    UNFILED,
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

  function move(destination: Destination | undefined) {
    if (!destination || moving || isCurrent(destination)) return;
    setError(null);
    startMove(async () => {
      let message: string | null = null;
      try {
        const result = await movePromptsAction({
          ids: prompts.map((prompt) => prompt.id),
          folderId: destination.id,
        });
        if (result.ok) {
          toast.success(movedMessage(prompts, result.data, destination), {
            action: {
              label: "Open",
              onClick: () =>
                router.push(
                  destination.id ? `/folders/${destination.id}` : "/unfiled",
                ),
            },
          });
        } else if (result.error === "not_found") {
          message =
            prompts.length === 1
              ? "This prompt no longer exists. It may have been deleted."
              : "These prompts no longer exist. They may have been deleted.";
        } else {
          message =
            Object.values(result.fieldErrors).flat()[0] ??
            "Couldn't move them.";
        }
      } catch {
        message = `Couldn't move ${prompts.length === 1 ? "the prompt" : "the prompts"}. ${OFFLINE}`;
      }
      // Updates after an await need their own transition to stay part of this one.
      startTransition(() => {
        if (message) {
          setError(message);
          return;
        }
        onOpenChange(false);
        reset();
        onMoved?.(destination.id);
      });
    });
  }

  const title =
    prompts.length === 1 && first
      ? `Move “${shorten(first.title)}” to…`
      : `Move ${pluralize(prompts.length, "prompt")} to…`;

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogContent className="gap-3 sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            Choose a folder, or Unfiled for no folder.
          </DialogDescription>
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
                move(shown[highlighted]);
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
                key={destination.id ?? "unfiled"}
                id={optionId(index)}
                role="option"
                aria-selected={index === highlighted}
                aria-disabled={here || moving || undefined}
                onMouseMove={() => {
                  if (!here) setActive(index);
                }}
                onClick={() => move(destination)}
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
