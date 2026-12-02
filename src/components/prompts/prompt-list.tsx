"use client";

import Link from "next/link";
import { useState } from "react";

import { DraggablePrompt } from "@/components/dnd/draggable-prompt";
import type { LibraryChoice } from "@/lib/library/types";
import type { PromptFormOptions } from "@/lib/prompts/form-values";
import type { PromptSort } from "@/lib/prompts/schemas";
import type { PromptListItem } from "@/lib/prompts/service";
import { resultPreview } from "@/lib/search";
import { toggleSelection } from "@/lib/selection";

import { BulkActionsBar } from "./bulk-actions-bar";
import { CopyButton } from "./copy-button";
import { FavoriteButton } from "./favorite-button";
import { Highlight } from "./highlight";
import { PromptItemMenu } from "./prompt-item-menu";
import {
  CategoryBadge,
  FolderLabel,
  SortDetail,
  TagList,
  WorkspaceLabel,
} from "./prompt-meta";

const firstLine = (text: string) => text.trim().split("\n")[0] ?? "";

const oneLine = (text: string) => text.replace(/\s+/g, " ");

const checkboxClass =
  "size-4 shrink-0 cursor-pointer rounded accent-primary select-none";

/**
 * The library as compact rows. Each row opens the prompt (its title link is
 * stretched over it), with a checkbox before it, tag links in it, and a star,
 * a copy button and a "…" menu after it, all above the stretched link, since a link
 * can't contain other controls. Checking rows (Shift-click checks a
 * range) brings up a bar of actions for them. Rows can be dragged onto a
 * sidebar folder; dragging a checked row takes all the checked ones. A search
 * result highlights the words that matched, and its second line shows the
 * part of the prompt where they are. Each row ends with what the list's sort
 * goes by, such as when it was updated or how often it was used. A prompt
 * from another library than the page's shows which workspace it's in.
 */
export function PromptList({
  prompts,
  sort = "updated",
  now,
  options,
  libraries,
  workspaceId = null,
}: {
  prompts: PromptListItem[];
  /** The list's sort. Search results have none: they show when it was updated. */
  sort?: PromptSort;
  now: Date;
  /** The page's library's folders, categories and tags, for the actions. */
  options: PromptFormOptions;
  /** Where prompts can be moved to, for "Move to…". */
  libraries: LibraryChoice[];
  /** The page's workspace, or null for the user's own library. */
  workspaceId?: string | null;
}) {
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  // The last row clicked, where a Shift-click range starts.
  const [anchor, setAnchor] = useState<number | null>(null);

  const ids = prompts.map((prompt) => prompt.id);
  // Only rows on this page count: a prompt that moved away or a previous page's
  // selection drops out.
  const chosen = prompts.filter((prompt) => selected.has(prompt.id));
  const allChecked = prompts.length > 0 && chosen.length === prompts.length;

  function toggle(index: number, shift: boolean) {
    setSelected((current) =>
      toggleSelection(ids, current, index, { shift, anchor }),
    );
    setAnchor(index);
  }

  function clear() {
    setSelected(new Set());
    setAnchor(null);
  }

  return (
    <div className="space-y-2">
      <label className="flex w-fit items-center gap-3 px-4 text-sm text-muted-foreground">
        <input
          type="checkbox"
          className={checkboxClass}
          checked={allChecked}
          ref={(input) => {
            if (input) input.indeterminate = chosen.length > 0 && !allChecked;
          }}
          onChange={() => {
            if (allChecked) clear();
            else setSelected(new Set(ids));
          }}
        />
        {chosen.length > 0
          ? `${chosen.length} of ${prompts.length} selected`
          : "Select all"}
      </label>

      <ul className="divide-y overflow-hidden rounded-xl border bg-card">
        {prompts.map((prompt, index) => {
          const isSelected = selected.has(prompt.id);
          const matches = prompt.matches ? new Set(prompt.matches) : undefined;
          // Close to the match, so it shows in a narrow row.
          const snippet =
            matches && resultPreview(prompt, matches, { context: 24 });
          // Dragging a selected row takes the whole selection with it.
          const dragged = isSelected ? chosen : [prompt];
          return (
            <li
              key={prompt.id}
              data-selected={isSelected || undefined}
              className="group/row data-selected:bg-muted/50"
            >
              <DraggablePrompt
                id={prompt.id}
                item={{
                  kind: "prompts",
                  ids: dragged.map((item) => item.id),
                  title: prompt.title,
                  workspaceIds: dragged.map((item) => item.workspaceId),
                  folderIds: dragged.map((item) => item.folder?.id ?? null),
                  onMoved: isSelected ? clear : undefined,
                }}
                className="relative"
              >
                <div className="grid gap-2 py-3 pr-28 pl-12 transition-colors group-hover/row:bg-muted/40 has-[[data-card-link]:focus-visible]:bg-muted/40 has-[[data-card-link]:focus-visible]:ring-3 has-[[data-card-link]:focus-visible]:ring-ring/50 has-[[data-card-link]:focus-visible]:ring-inset md:grid-cols-[minmax(0,1fr)_auto] md:items-center md:gap-6">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      {/* Stretched over the whole row, so clicking anywhere
                          opens the prompt. The tags and controls sit above it. */}
                      <Link
                        href={`/prompts/${prompt.id}`}
                        data-card-link
                        className="line-clamp-2 font-medium break-words outline-none after:absolute after:inset-0 md:line-clamp-1"
                      >
                        <Highlight text={prompt.title} matches={matches} />
                      </Link>
                    </div>
                    <p className="truncate text-sm text-muted-foreground">
                      <Highlight
                        text={
                          snippet ? oneLine(snippet) : firstLine(prompt.body)
                        }
                        matches={matches}
                      />
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted-foreground md:flex-nowrap md:justify-end">
                    <TagList tags={prompt.tags} max={2} matches={matches} />
                    {prompt.category ? (
                      <CategoryBadge category={prompt.category} />
                    ) : null}
                    {prompt.workspace && prompt.workspace.id !== workspaceId ? (
                      <WorkspaceLabel workspace={prompt.workspace} />
                    ) : null}
                    {prompt.folder ? (
                      <FolderLabel folder={prompt.folder} />
                    ) : null}
                    <SortDetail
                      prompt={prompt}
                      sort={sort}
                      now={now}
                      className="md:min-w-24 md:text-right"
                    />
                  </div>
                </div>
                {/* Clicks around the controls still reach the row's link. */}
                <div className="pointer-events-none absolute inset-y-0 left-4 flex items-center *:pointer-events-auto">
                  <input
                    type="checkbox"
                    aria-label={`Select “${prompt.title}”`}
                    className={checkboxClass}
                    checked={isSelected}
                    readOnly
                    // A click, not a change, so Shift can be read for a range.
                    onClick={(event) => toggle(index, event.shiftKey)}
                  />
                </div>
                <div className="pointer-events-none absolute inset-y-0 right-2 flex items-center gap-0.5 *:pointer-events-auto">
                  <FavoriteButton prompt={prompt} />
                  <CopyButton prompt={prompt} iconOnly />
                  <PromptItemMenu prompt={prompt} libraries={libraries} />
                </div>
              </DraggablePrompt>
            </li>
          );
        })}
      </ul>

      {chosen.length > 0 ? (
        <BulkActionsBar
          selected={chosen}
          options={options}
          libraries={libraries}
          onDone={clear}
        />
      ) : null}
    </div>
  );
}
