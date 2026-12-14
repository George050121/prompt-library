import Link from "next/link";
import { useId } from "react";

import type { DiscoverItem } from "@/lib/catalog/discover";

import { AddsThisWeek, Stars, VideoCount } from "./catalog-meta";

/**
 * Trending this week, at the top of Discover (PRO-59): the items people added
 * to their libraries most in the last 7 days, with the source's stars counted
 * too, highest first. Each opens its page. Says so when nothing's been added
 * this week.
 */
export function TrendingThisWeek({ items }: { items: DiscoverItem[] }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <div className="space-y-1">
        <h2 id={id} className="text-lg font-semibold tracking-tight">
          Trending this week
        </h2>
        <p className="text-sm text-muted-foreground">
          {items.length > 0
            ? "What people here added to their libraries most in the last 7 days, with stars on GitHub counted too."
            : "Nothing’s been added from Discover this week yet. Skills people add to their libraries show up here."}
        </p>
      </div>
      {items.length > 0 ? (
        <ol
          aria-labelledby={id}
          className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5"
        >
          {items.map((item, index) => (
            <li key={item.id}>
              <TrendingCard item={item} rank={index + 1} />
            </li>
          ))}
        </ol>
      ) : null}
    </section>
  );
}

function TrendingCard({ item, rank }: { item: DiscoverItem; rank: number }) {
  return (
    <article className="relative flex h-full gap-3 rounded-xl border bg-card p-3 text-card-foreground shadow-xs transition-colors hover:border-foreground/20 hover:bg-muted/30 has-[[data-card-link]:focus-visible]:border-ring has-[[data-card-link]:focus-visible]:ring-3 has-[[data-card-link]:focus-visible]:ring-ring/50">
      {/* The list's order says the rank to screen readers. */}
      <span
        className="text-2xl leading-none font-semibold text-muted-foreground tabular-nums"
        aria-hidden
      >
        {rank}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <h3 className="truncate leading-snug font-medium">
          <Link
            href={`/discover/${item.id}`}
            data-card-link
            className="outline-none after:absolute after:inset-0 after:rounded-xl"
          >
            {item.name}
          </Link>
        </h3>
        <p className="truncate text-xs text-muted-foreground">
          {item.source.repo}
        </p>
        <dl className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
          <div>
            <dt className="sr-only">Trending</dt>
            <dd className="font-medium">
              <AddsThisWeek count={item.addsThisWeek} />
            </dd>
          </div>
          <div className="text-muted-foreground">
            <dt className="sr-only">Stars</dt>
            <dd>
              <Stars count={item.source.stars} />
            </dd>
          </div>
          {item.videoCount > 0 ? (
            <div className="text-muted-foreground">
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
