"use client";

import { Plus, X } from "lucide-react";
import { useId, useRef, useState } from "react";

import type { TagOption } from "@/lib/prompts/form-values";
import { normalizeTagName, TAG_LIMITS } from "@/lib/tags/names";
import { cn } from "@/lib/utils";

/** How many suggestions to show at once. */
const SHOWN = 8;

type Suggestion =
  { kind: "existing"; tag: TagOption } | { kind: "new"; name: string };

/**
 * Picks a prompt's tags: chips for the chosen ones, and a text box that
 * suggests the user's other tags as they type. Enter or a comma adds the
 * highlighted suggestion, or the typed name as a new tag if there's no such
 * tag yet; new tags are created when the prompt is saved. Backspace in the
 * empty box removes the last tag.
 */
export function TagInput({
  id,
  tags,
  selectedIds,
  newTags,
  onChange,
  max,
  invalid,
  describedBy,
}: {
  /** The text box's ID, for its label. */
  id: string;
  /** All of the user's tags. */
  tags: TagOption[];
  selectedIds: string[];
  newTags: string[];
  onChange: (next: { tagIds: string[]; newTags: string[] }) => void;
  /** The most tags a prompt can have. */
  max: number;
  invalid?: boolean;
  describedBy?: string;
}) {
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  // Whether the arrow keys picked a suggestion, so Enter in an empty box adds
  // it rather than nothing.
  const [browsing, setBrowsing] = useState(false);

  const selected = selectedIds
    .map((tagId) => tags.find((tag) => tag.id === tagId))
    .filter((tag): tag is TagOption => tag !== undefined);
  const count = selected.length + newTags.length;
  const full = count >= max;

  const name = normalizeTagName(query);
  const available = tags.filter((tag) => !selectedIds.includes(tag.id));
  // Names that start with what's typed come first, then ones that contain it.
  const matches = name
    ? [
        ...available.filter((tag) => tag.name.startsWith(name)),
        ...available.filter(
          (tag) => !tag.name.startsWith(name) && tag.name.includes(name),
        ),
      ]
    : available;
  const exists =
    tags.some((tag) => tag.name === name) || newTags.includes(name);
  const suggestions: Suggestion[] = [
    ...matches
      .slice(0, SHOWN)
      .map((tag) => ({ kind: "existing" as const, tag })),
    ...(name && !exists && name.length <= TAG_LIMITS.name
      ? [{ kind: "new" as const, name }]
      : []),
  ];
  const highlighted = Math.min(active, Math.max(0, suggestions.length - 1));
  const showList = open && !full && suggestions.length > 0;
  const optionId = (index: number) => `${listId}-option-${index}`;

  function add(suggestion: Suggestion | undefined) {
    if (!suggestion || full) return;
    if (suggestion.kind === "existing") {
      onChange({ tagIds: [...selectedIds, suggestion.tag.id], newTags });
    } else {
      onChange({ tagIds: selectedIds, newTags: [...newTags, suggestion.name] });
    }
    setQuery("");
    setActive(0);
    setBrowsing(false);
  }

  /**
   * Adds typed names: for each, the tag with that name, or a new tag. Names
   * that are empty, too long or already chosen are skipped, and so is anything
   * past the tag limit. `rest` stays in the text box.
   */
  function addNames(raws: string[], rest = "") {
    const tagIds = [...selectedIds];
    const names = [...newTags];
    for (const raw of raws) {
      if (tagIds.length + names.length >= max) break;
      const tagName = normalizeTagName(raw);
      const existing = tags.find((tag) => tag.name === tagName);
      if (existing) {
        if (!tagIds.includes(existing.id)) tagIds.push(existing.id);
      } else if (
        tagName &&
        tagName.length <= TAG_LIMITS.name &&
        !names.includes(tagName)
      ) {
        names.push(tagName);
      }
    }
    if (
      tagIds.length !== selectedIds.length ||
      names.length !== newTags.length
    ) {
      onChange({ tagIds, newTags: names });
    }
    setQuery(rest);
    setActive(0);
    setBrowsing(false);
  }

  function remove(chip: { id?: string; name: string }) {
    onChange(
      chip.id
        ? { tagIds: selectedIds.filter((tagId) => tagId !== chip.id), newTags }
        : {
            tagIds: selectedIds,
            newTags: newTags.filter((n) => n !== chip.name),
          },
    );
    inputRef.current?.focus();
  }

  const chips = [
    ...selected.map((tag) => ({ id: tag.id, name: tag.name, isNew: false })),
    ...newTags.map((tagName) => ({
      id: undefined,
      name: tagName,
      isNew: true,
    })),
  ];

  return (
    <div className="relative">
      <div
        className={cn(
          "flex min-h-8 flex-wrap items-center gap-1.5 rounded-lg border border-input bg-transparent px-2 py-1 transition-colors focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 dark:bg-input/30",
          invalid &&
            "border-destructive ring-3 ring-destructive/20 dark:border-destructive/50",
        )}
        // Clicking around the chips puts the cursor in the text box.
        onMouseDown={(event) => {
          if (event.target === event.currentTarget) {
            event.preventDefault();
            inputRef.current?.focus();
          }
        }}
      >
        {chips.length > 0 ? (
          <ul className="contents" aria-label="Chosen tags">
            {chips.map((chip) => (
              <li
                key={chip.id ?? `new:${chip.name}`}
                className="inline-flex h-6 items-center gap-1 rounded-full bg-secondary pr-1 pl-2.5 text-xs font-medium text-secondary-foreground"
              >
                #{chip.name}
                {chip.isNew ? (
                  <span className="text-muted-foreground">(new)</span>
                ) : null}
                <button
                  type="button"
                  aria-label={`Remove #${chip.name}`}
                  onClick={() => remove(chip)}
                  className="flex size-4 items-center justify-center rounded-full text-muted-foreground outline-none hover:bg-background hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <X className="size-3" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        <input
          ref={inputRef}
          id={id}
          data-field="tagIds"
          role="combobox"
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={showList ? optionId(highlighted) : undefined}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          autoComplete="off"
          disabled={full && query === ""}
          placeholder={
            full
              ? `${max} tags at most`
              : chips.length > 0
                ? "Add a tag…"
                : "Add tags…"
          }
          value={query}
          onChange={(event) => {
            const next = event.target.value;
            // A comma ends a tag. Pasting "email, summary" adds both.
            if (next.includes(",")) {
              const parts = next.split(",");
              const rest = parts.pop() ?? "";
              addNames(parts, rest);
              return;
            }
            setQuery(next);
            setActive(0);
            setBrowsing(false);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              setOpen(true);
              if (suggestions.length === 0) return;
              const step = event.key === "ArrowDown" ? 1 : -1;
              // The first press highlights the first suggestion.
              setBrowsing(true);
              if (!browsing && query.trim() === "") return setActive(0);
              setActive(
                (highlighted + step + suggestions.length) % suggestions.length,
              );
            } else if (event.key === "Enter") {
              // Never submit the form from here.
              event.preventDefault();
              if (showList && (query.trim() !== "" || browsing)) {
                add(suggestions[highlighted]);
              } else {
                addNames([query]);
              }
            } else if (event.key === "Escape" && showList) {
              event.preventDefault();
              event.stopPropagation();
              setOpen(false);
            } else if (event.key === "Backspace" && query === "") {
              const last = chips.at(-1);
              if (last) remove(last);
            }
          }}
          className="h-6 min-w-24 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed"
        />
      </div>

      {showList ? (
        <ul
          id={listId}
          role="listbox"
          aria-label="Tag suggestions"
          className="absolute z-20 mt-1 max-h-60 w-full overflow-y-auto rounded-lg bg-popover p-1 text-sm text-popover-foreground shadow-md ring-1 ring-foreground/10"
        >
          {suggestions.map((suggestion, index) => (
            <li
              key={
                suggestion.kind === "existing"
                  ? suggestion.tag.id
                  : `new:${suggestion.name}`
              }
              id={optionId(index)}
              role="option"
              aria-selected={index === highlighted}
              // Keep focus in the text box when picking with the mouse.
              onMouseDown={(event) => event.preventDefault()}
              onMouseMove={() => setActive(index)}
              onClick={() => add(suggestion)}
              className={cn(
                "flex cursor-pointer items-center gap-1.5 rounded-md px-2 py-1.5",
                index === highlighted && "bg-accent text-accent-foreground",
              )}
            >
              {suggestion.kind === "existing" ? (
                `#${suggestion.tag.name}`
              ) : (
                <>
                  <Plus
                    className="size-3.5 text-muted-foreground"
                    aria-hidden
                  />
                  Create #{suggestion.name}
                </>
              )}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
