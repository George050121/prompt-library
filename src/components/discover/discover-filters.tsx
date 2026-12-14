"use client";

import { Loader2, Search, X } from "lucide-react";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useId,
  useOptimistic,
  useRef,
  useState,
  useTransition,
} from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import {
  DISCOVER_SORT_LABELS,
  DISCOVER_SORTS,
  type DiscoverParams,
  discoverHref,
  discoverSort,
  hasDiscoverFilters,
} from "@/lib/catalog/discover-params";
import { MAX_SEARCH_LENGTH, normalizeSearch } from "@/lib/search";
import { cn } from "@/lib/utils";

/** How long typing has to pause before the results update. */
export const SEARCH_DELAY_MS = 300;

/**
 * Discover's search box, its workflow and source filters, and its sort. Each
 * change goes into the URL, so a view can be bookmarked and shared, and Back
 * undoes it. Typing searches once it pauses, or at once with Enter. Before
 * the page's code loads, it's a plain form that does the same.
 */
export function DiscoverFilters({
  params,
  tags,
  sources,
}: {
  params: DiscoverParams;
  /** Every workflow tag on Discover. */
  tags: string[];
  /** Every source on Discover. */
  sources: { key: string; repo: string }[];
}) {
  const id = useId();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  // Shows each choice at once, while the results load.
  const [current, setCurrent] = useOptimistic(params);
  const timer = useRef<number | undefined>(undefined);
  // Where focus goes when Clear disappears.
  const searchInput = useRef<HTMLInputElement>(null);

  const urlSearch = params.search ?? "";
  const [value, setValue] = useState(urlSearch);
  // The search this box last put in the URL, until the URL has it.
  const [sent, setSent] = useState<string | null>(null);
  const [shown, setShown] = useState(urlSearch);
  if (urlSearch !== shown) {
    setShown(urlSearch);
    setSent(null);
    // When the URL's search changes another way (a tag link, Back, Clear),
    // show it. When it's the search the box sent, leave the box alone: more
    // may have been typed since.
    if (urlSearch !== sent) setValue(urlSearch);
  }

  // The latest params, for a search that runs after typing pauses.
  const latest = useRef(params);
  useEffect(() => {
    latest.current = params;
  }, [params]);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  function go(next: DiscoverParams) {
    window.clearTimeout(timer.current);
    timer.current = undefined;
    setSent(next.search ?? "");
    startTransition(() => {
      setCurrent(next);
      router.push(discoverHref(next), { scroll: false });
    });
  }

  function search(text: string) {
    const next = normalizeSearch(text);
    if ((next ?? "") === (latest.current.search ?? "")) return;
    go({ ...latest.current, search: next });
  }

  function type(text: string) {
    setValue(text);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => search(text), SEARCH_DELAY_MS);
  }

  // A filter or sort keeps what's typed, even if it hasn't been searched yet.
  function filter(change: Pick<DiscoverParams, "tag" | "source" | "sort">) {
    go({ ...current, search: normalizeSearch(value), ...change });
  }

  // A tag or source the URL names that Discover no longer has stays listed,
  // so the menu shows what's chosen.
  const tagOptions =
    current.tag && !tags.includes(current.tag) ? [...tags, current.tag] : tags;
  const sourceOptions =
    current.source && !sources.some(({ key }) => key === current.source)
      ? [...sources, { key: current.source, repo: current.source }]
      : sources;

  return (
    <form
      role="search"
      aria-label="Discover"
      action="/discover"
      onSubmit={(event) => {
        event.preventDefault();
        search(value);
      }}
      className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end"
    >
      <div className="flex min-w-0 flex-col gap-1.5 sm:w-72">
        <Label htmlFor={`${id}-search`}>Search Discover</Label>
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            ref={searchInput}
            id={`${id}-search`}
            name="q"
            type="search"
            value={value}
            onChange={(event) => type(event.target.value)}
            maxLength={MAX_SEARCH_LENGTH}
            placeholder="Titles and descriptions"
            autoComplete="off"
            className="pl-8"
          />
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-tag`}>Workflow</Label>
        <NativeSelect
          id={`${id}-tag`}
          name="tag"
          value={current.tag ?? ""}
          onChange={(event) => filter({ tag: event.target.value || undefined })}
          className="w-full sm:w-44"
        >
          <NativeSelectOption value="">All workflows</NativeSelectOption>
          {tagOptions.map((tag) => (
            <NativeSelectOption key={tag} value={tag}>
              {tag}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-source`}>Source</Label>
        <NativeSelect
          id={`${id}-source`}
          name="source"
          value={current.source ?? ""}
          onChange={(event) =>
            filter({ source: event.target.value || undefined })
          }
          className="w-full sm:w-52"
        >
          <NativeSelectOption value="">All sources</NativeSelectOption>
          {sourceOptions.map((source) => (
            <NativeSelectOption key={source.key} value={source.key}>
              {source.repo}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-sort`}>Sort</Label>
        <NativeSelect
          id={`${id}-sort`}
          name="sort"
          value={discoverSort(current)}
          onChange={(event) => {
            const sort = event.target.value;
            filter({
              sort: sort === "stars" || sort === "newest" ? sort : undefined,
            });
          }}
          className="w-full sm:w-40"
        >
          {DISCOVER_SORTS.map((sort) => (
            <NativeSelectOption key={sort} value={sort}>
              {DISCOVER_SORT_LABELS[sort]}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>

      <div className="flex items-center gap-2">
        {hasDiscoverFilters(current) ? (
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              setValue("");
              // Clears the search and filters, not the sort.
              go({ sort: current.sort });
              searchInput.current?.focus();
            }}
          >
            <X data-icon="inline-start" aria-hidden />
            Clear
          </Button>
        ) : null}
        <Loader2
          className={cn(
            "size-4 animate-spin text-muted-foreground",
            !pending && "invisible",
          )}
          aria-hidden
        />
      </div>
    </form>
  );
}
