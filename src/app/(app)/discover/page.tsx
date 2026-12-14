import { Compass, SearchX } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { CatalogCard } from "@/components/discover/catalog-card";
import { DiscoverFilters } from "@/components/discover/discover-filters";
import { TrendingThisWeek } from "@/components/discover/trending-this-week";
import { EmptyState } from "@/components/empty-state";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  type DiscoverSort,
  discoverSort,
  hasDiscoverFilters,
  parseDiscoverParams,
} from "@/lib/catalog/discover-params";
import { getMyDiscoverPage } from "@/lib/catalog/queries";
import { pluralize } from "@/lib/format";

export const metadata: Metadata = { title: "Discover" };

/** How the count above the list says it's sorted. */
const SORTED: Record<DiscoverSort, string> = {
  trending: "trending first",
  stars: "most stars first",
  newest: "newest first",
};

// Popular public skills and prompts (PRO-58), from the catalog a daily job
// reads from GitHub (PRO-57), trending first (PRO-59). Anyone signed in can
// open one, add it to their library or export it as a Claude Code skill.
export default function DiscoverPage({ searchParams }: PageProps<"/discover">) {
  return (
    <div className="flex flex-1 flex-col gap-6 p-4 sm:p-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Discover</h1>
        <p className="text-sm text-muted-foreground">
          Popular skills and prompts from GitHub, picked by hand. Open one to
          read it, add it to your library, or export it as a Claude Code skill.
        </p>
      </div>
      {/* Reads the session and the URL, so it streams in behind a Suspense boundary. */}
      <Suspense fallback={<DiscoverSkeleton />}>
        <DiscoverResults searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function DiscoverResults({
  searchParams,
}: Pick<PageProps<"/discover">, "searchParams">) {
  const params = parseDiscoverParams(await searchParams);
  const { items, trending, tags, sources } = await getMyDiscoverPage(params);
  const filtered = hasDiscoverFilters(params);

  return (
    <>
      <DiscoverFilters params={params} tags={tags} sources={sources} />
      {/* Above the whole list; searching or filtering hides it. */}
      {!filtered && items.length > 0 ? (
        <TrendingThisWeek items={trending} />
      ) : null}
      {items.length > 0 ? (
        <section
          aria-labelledby="discover-list"
          className="flex flex-col gap-3"
        >
          <div className="space-y-1">
            <h2
              id="discover-list"
              className={
                filtered ? "sr-only" : "text-lg font-semibold tracking-tight"
              }
            >
              {filtered ? "Results" : "All skills"}
            </h2>
            <p role="status" className="text-sm text-muted-foreground">
              {pluralize(items.length, "skill")}, {SORTED[discoverSort(params)]}
            </p>
          </div>
          <ul
            aria-label="Skills"
            className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3"
          >
            {items.map((item) => (
              <li key={item.id}>
                <CatalogCard item={item} params={params} />
              </li>
            ))}
          </ul>
        </section>
      ) : filtered ? (
        <EmptyState
          icon={SearchX}
          title="Nothing matches"
          description="Try other words, or another workflow or source."
        >
          <Link href="/discover" className={buttonVariants()}>
            Show everything
          </Link>
        </EmptyState>
      ) : (
        <EmptyState
          icon={Compass}
          title="Nothing to discover yet"
          description="Skills and prompts show up here once they’ve been read from GitHub, which happens every day."
        />
      )}
    </>
  );
}

function DiscoverSkeleton() {
  return (
    <div
      className="flex flex-col gap-6"
      aria-busy="true"
      role="status"
      aria-label="Loading Discover"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
        <Skeleton className="h-14 w-full sm:w-72" />
        <Skeleton className="h-14 w-full sm:w-44" />
        <Skeleton className="h-14 w-full sm:w-52" />
        <Skeleton className="h-14 w-full sm:w-40" />
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5">
        {Array.from({ length: 5 }, (_, index) => (
          <Skeleton key={index} className="h-24 rounded-xl" />
        ))}
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 6 }, (_, index) => (
          <Skeleton key={index} className="h-48 rounded-xl" />
        ))}
      </div>
    </div>
  );
}
