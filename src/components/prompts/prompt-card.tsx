import Link from "next/link";

import { DraggablePrompt } from "@/components/dnd/draggable-prompt";
import { excerpt } from "@/lib/format";
import type { LibraryChoice } from "@/lib/library/types";
import type { PromptSort } from "@/lib/prompts/schemas";
import type { PromptListItem } from "@/lib/prompts/service";
import { resultPreview } from "@/lib/search";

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

/**
 * One prompt in the library grid. The whole card opens the prompt (its title
 * link is stretched over it) and can be dragged onto a sidebar folder. Its tag
 * chips link to their tags, and a star, a copy button and a "…" menu sit in
 * its top corner, all above the stretched link, since a link can't contain others.
 * A search result highlights the words that matched, and previews the part of
 * the prompt where they are. Its corner shows what the list's sort goes by,
 * such as when it was updated or how often it was used. A prompt from another
 * library than the page's shows which workspace it's in.
 */
export function PromptCard({
  prompt,
  sort = "updated",
  now,
  libraries,
  workspaceId = null,
}: {
  prompt: PromptListItem;
  /** The list's sort. Search results have none: they show when it was updated. */
  sort?: PromptSort;
  now: Date;
  /** Where it can be moved to, for "Move to…". */
  libraries: LibraryChoice[];
  /** The page's workspace, or null for the user's own library. */
  workspaceId?: string | null;
}) {
  const matches = prompt.matches ? new Set(prompt.matches) : undefined;
  const preview =
    (matches && resultPreview(prompt, matches)) ?? excerpt(prompt.body);
  return (
    <DraggablePrompt
      id={prompt.id}
      item={{
        kind: "prompts",
        ids: [prompt.id],
        title: prompt.title,
        workspaceIds: [prompt.workspaceId],
        folderIds: [prompt.folder?.id ?? null],
      }}
      className="group/card relative h-full"
    >
      <div className="flex h-full flex-col gap-3 rounded-xl border bg-card p-4 text-card-foreground shadow-xs transition-colors group-hover/card:border-foreground/20 group-hover/card:bg-muted/30 has-[[data-card-link]:focus-visible]:border-ring has-[[data-card-link]:focus-visible]:ring-3 has-[[data-card-link]:focus-visible]:ring-ring/50">
        {/* Room on the right for the star, copy button and menu. */}
        <div className="pr-24">
          <h3 className="line-clamp-2 leading-snug font-medium">
            {/* Stretched over the whole card, so clicking anywhere opens the
                prompt. The tags and buttons sit above it. */}
            <Link
              href={`/prompts/${prompt.id}`}
              data-card-link
              className="outline-none after:absolute after:inset-0 after:rounded-xl"
            >
              <Highlight text={prompt.title} matches={matches} />
            </Link>
          </h3>
        </div>

        <p className="line-clamp-3 text-sm whitespace-pre-line text-muted-foreground">
          <Highlight text={preview} matches={matches} />
        </p>

        <div className="mt-auto space-y-2">
          <TagList tags={prompt.tags} matches={matches} />
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted-foreground">
            {prompt.category ? (
              <CategoryBadge category={prompt.category} />
            ) : null}
            {prompt.workspace && prompt.workspace.id !== workspaceId ? (
              <WorkspaceLabel workspace={prompt.workspace} />
            ) : null}
            {prompt.folder ? <FolderLabel folder={prompt.folder} /> : null}
            <SortDetail
              prompt={prompt}
              sort={sort}
              now={now}
              className="ml-auto"
            />
          </div>
        </div>
      </div>
      <div className="absolute top-3 right-3 flex gap-0.5">
        <FavoriteButton prompt={prompt} />
        <CopyButton prompt={prompt} iconOnly />
        <PromptItemMenu prompt={prompt} libraries={libraries} />
      </div>
    </DraggablePrompt>
  );
}
