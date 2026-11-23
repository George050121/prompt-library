import { Star } from "lucide-react";
import Link from "next/link";

import { excerpt } from "@/lib/format";
import type { PromptDTO } from "@/lib/prompts/service";

import { CategoryBadge, FolderLabel, TagList, UpdatedAt } from "./prompt-meta";

/** One prompt in the library grid. The whole card links to the prompt. */
export function PromptCard({ prompt, now }: { prompt: PromptDTO; now: Date }) {
  return (
    <Link
      href={`/prompts/${prompt.id}`}
      className="group flex h-full flex-col gap-3 rounded-xl border bg-card p-4 text-card-foreground shadow-xs transition-colors outline-none hover:border-foreground/20 hover:bg-muted/30 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <div className="flex items-start justify-between gap-2">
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
  );
}
