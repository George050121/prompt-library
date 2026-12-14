import Link from "next/link";

import { PersonAvatar } from "@/components/person-avatar";
import type { CatalogListItem } from "@/lib/catalog/discover";
import type { DiscoverParams } from "@/lib/catalog/discover-params";

import { AddsThisWeek, Stars, VideoCount, WorkflowTags } from "./catalog-meta";

/**
 * One skill or prompt on Discover: its title, description, workflow tags,
 * author, source repo, stars and license, and its adds this week and videos
 * if it has any. The whole card opens it (its title link is stretched over it); its
 * tags link to Discover filtered by them.
 */
export function CatalogCard({
  item,
  params,
}: {
  item: CatalogListItem & { addsThisWeek?: number };
  /** The page's search and filters, kept by the tag links. */
  params: DiscoverParams;
}) {
  return (
    <article className="group/card relative flex h-full flex-col gap-3 rounded-xl border bg-card p-4 text-card-foreground shadow-xs transition-colors hover:border-foreground/20 hover:bg-muted/30 has-[[data-card-link]:focus-visible]:border-ring has-[[data-card-link]:focus-visible]:ring-3 has-[[data-card-link]:focus-visible]:ring-ring/50">
      <h3 className="line-clamp-2 leading-snug font-medium break-words">
        {/* Stretched over the whole card, so clicking anywhere opens it. The
            tag links sit above it. */}
        <Link
          href={`/discover/${item.id}`}
          data-card-link
          className="outline-none after:absolute after:inset-0 after:rounded-xl"
        >
          {item.name}
        </Link>
      </h3>

      <p className="line-clamp-3 text-sm break-words text-muted-foreground">
        {item.description || "No description."}
      </p>

      <div className="mt-auto flex flex-col gap-3">
        <WorkflowTags tags={item.tags} params={params} />
        <dl className="flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-muted-foreground">
          {/* The author on a line of its own; the rest share the next. */}
          <div className="flex min-w-0 basis-full items-center text-sm text-foreground">
            <dt className="sr-only">Author</dt>
            <dd className="flex min-w-0 items-center gap-2">
              <PersonAvatar
                person={{
                  name: item.author.name,
                  image: item.author.avatarUrl,
                }}
                size="sm"
              />
              <span className="truncate">{item.author.name}</span>
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="sr-only">Source</dt>
            <dd className="truncate">{item.source.repo}</dd>
          </div>
          <div>
            <dt className="sr-only">Stars</dt>
            <dd>
              <Stars count={item.source.stars} />
            </dd>
          </div>
          <div>
            <dt className="sr-only">License</dt>
            <dd>{item.license ?? "License not confirmed"}</dd>
          </div>
          {item.addsThisWeek ? (
            <div>
              <dt className="sr-only">Trending</dt>
              <dd>
                <AddsThisWeek count={item.addsThisWeek} />
              </dd>
            </div>
          ) : null}
          {item.videoCount > 0 ? (
            <div>
              <dt className="sr-only">Videos</dt>
              <dd>
                <VideoCount count={item.videoCount} />
              </dd>
            </div>
          ) : null}
        </dl>
      </div>
    </article>
  );
}
