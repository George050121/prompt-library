import { Star } from "lucide-react";
import Link from "next/link";

import { DraggablePrompt } from "@/components/dnd/draggable-prompt";
import type { FolderOption } from "@/lib/folder-tree";
import { excerpt } from "@/lib/format";
import type { PromptDTO } from "@/lib/prompts/service";

import { CopyButton } from "./copy-button";
import { PromptItemMenu } from "./prompt-item-menu";
import { CategoryBadge, FolderLabel, TagList, UpdatedAt } from "./prompt-meta";

/**
 * One prompt in the library grid. The whole card links to the prompt and can
 * be dragged onto a sidebar folder, and a copy button and "…" menu sit in its
 * top corner. They're laid over the card rather than inside the link, since a
 * link can't contain buttons.
 */
export function PromptCard({
  prompt,
  now,
  folders,
}: {
  prompt: PromptDTO;
  now: Date;
  /** The user's folders, for "Move to…". */
  folders: FolderOption[];
}) {
  return (
    <DraggablePrompt
      id={prompt.id}
      item={{
        kind: "prompts",
        ids: [prompt.id],
        title: prompt.title,
        folderIds: [prompt.folder?.id ?? null],
      }}
      className="group/card relative h-full"
    >
      <Link
        href={`/prompts/${prompt.id}`}
        className="flex h-full flex-col gap-3 rounded-xl border bg-card p-4 text-card-foreground shadow-xs transition-colors outline-none group-hover/card:border-foreground/20 group-hover/card:bg-muted/30 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        {/* Room on the right for the copy button and menu. */}
        <div className="flex items-start justify-between gap-2 pr-16">
          <h3 className="line-clamp-2 leading-snug font-medium">
            {prompt.title}
          </h3>
          {prompt.isFavorite ? (
            <span className="mt-0.5 shrink-0" title="Favorite">
              <Star
                className="size-4 fill-amber-400 text-amber-400"
                aria-hidden
              />
              <span className="sr-only">Favorite</span>
            </span>
          ) : null}
        </div>

        <p className="line-clamp-3 text-sm whitespace-pre-line text-muted-foreground">
          {excerpt(prompt.body)}
        </p>

        <div className="mt-auto space-y-2">
          <TagList tags={prompt.tags} />
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted-foreground">
            {prompt.category ? (
              <CategoryBadge category={prompt.category} />
            ) : null}
            {prompt.folder ? <FolderLabel folder={prompt.folder} /> : null}
            <UpdatedAt date={prompt.updatedAt} now={now} className="ml-auto" />
          </div>
        </div>
      </Link>
      <div className="absolute top-3 right-3 flex gap-0.5">
        <CopyButton prompt={prompt} iconOnly />
        <PromptItemMenu prompt={prompt} folders={folders} />
      </div>
    </DraggablePrompt>
  );
}
