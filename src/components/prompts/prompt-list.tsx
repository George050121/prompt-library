import { Star } from "lucide-react";
import Link from "next/link";

import type { PromptDTO } from "@/lib/prompts/service";

import { CategoryBadge, FolderLabel, TagList, UpdatedAt } from "./prompt-meta";

const firstLine = (text: string) => text.trim().split("\n")[0] ?? "";

/** The library as compact rows. Each row links to the prompt. */
export function PromptList({
  prompts,
  now,
}: {
  prompts: PromptDTO[];
  now: Date;
}) {
  return (
    <ul className="divide-y overflow-hidden rounded-xl border bg-card">
      {prompts.map((prompt) => (
        <li key={prompt.id}>
          <Link
            href={`/prompts/${prompt.id}`}
            className="grid gap-2 px-4 py-3 transition-colors outline-none hover:bg-muted/40 focus-visible:bg-muted/40 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset md:grid-cols-[minmax(0,1fr)_auto] md:items-center md:gap-6"
          >
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="truncate font-medium">{prompt.title}</span>
                {prompt.isFavorite ? (
                  <span className="shrink-0" title="Favorite">
                    <Star
                      className="size-3.5 fill-amber-400 text-amber-400"
                      aria-hidden
                    />
                    <span className="sr-only">Favorite</span>
                  </span>
                ) : null}
              </div>
              <p className="truncate text-sm text-muted-foreground">
                {firstLine(prompt.body)}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted-foreground md:flex-nowrap md:justify-end">
              <TagList tags={prompt.tags} max={2} />
              {prompt.category ? (
                <CategoryBadge category={prompt.category} />
              ) : null}
              {prompt.folder ? <FolderLabel folder={prompt.folder} /> : null}
              <UpdatedAt
                date={prompt.updatedAt}
                now={now}
                className="md:w-24 md:text-right"
              />
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}
