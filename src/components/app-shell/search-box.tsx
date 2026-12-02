"use client";

import { Loader2, Search, X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

import { Input } from "@/components/ui/input";
import { Kbd } from "@/components/ui/kbd";
import { useShortcut } from "@/hooks/use-shortcut";
import { isLibraryPath } from "@/lib/library/paths";
import { MAX_SEARCH_LENGTH, normalizeSearch } from "@/lib/search";

/** How long typing has to pause before the results update. */
export const SEARCH_DELAY_MS = 300;

/**
 * A library's URL for a search, on its first page: the user's own (`/`,
 * which searches their workspaces too), or a workspace's. Pass the library's
 * current query to keep its filters and view.
 */
export function searchHref(
  search: string,
  current?: URLSearchParams,
  path = "/",
): string {
  const params = new URLSearchParams();
  if (search) params.set("q", search);
  for (const [key, value] of current ?? new URLSearchParams()) {
    if (key !== "q" && key !== "page") params.append(key, value);
  }
  const query = params.toString();
  return query ? `${path}?${query}` : path;
}

/** A library's search in a URL; other pages have none. */
const searchIn = (pathname: string, query: URLSearchParams) =>
  isLibraryPath(pathname)
    ? (normalizeSearch(query.get("q") ?? undefined) ?? "")
    : "";

/**
 * The top bar's search box. Typing searches the library once it pauses, or
 * at once with Enter, keeping the library's filters: a workspace's on its
 * page, and otherwise everything (`/?q=`), the user's own prompts and their
 * workspaces'. From any other page it opens All prompts with the results.
 */
export function SearchBox() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [pending, startTransition] = useTransition();
  const input = useRef<HTMLInputElement>(null);
  const timer = useRef<number | undefined>(undefined);

  const urlSearch = searchIn(pathname, searchParams);
  const [value, setValue] = useState(urlSearch);
  // The search this box last put in the URL, until the URL has it.
  const [sent, setSent] = useState<string | null>(null);
  const [shown, setShown] = useState(urlSearch);
  if (urlSearch !== shown) {
    setShown(urlSearch);
    setSent(null);
    // When the URL's search changes another way (a link, Back, "Clear
    // search"), show it. When it's the search the box sent, leave the box
    // alone: more may have been typed since.
    if (urlSearch !== sent) setValue(urlSearch);
  }

  useEffect(() => () => window.clearTimeout(timer.current), []);

  // "/" jumps to the search box from anywhere.
  useShortcut("/", () => {
    input.current?.focus();
    input.current?.select();
  });

  function search(text: string) {
    window.clearTimeout(timer.current);
    timer.current = undefined;
    const next = normalizeSearch(text) ?? "";
    // The URL now, which may have changed since the typing started.
    const path = window.location.pathname;
    const onLibrary = isLibraryPath(path);
    const query = new URLSearchParams(window.location.search);
    const current = searchIn(path, query);
    if (next === current) return;
    const href = onLibrary ? searchHref(next, query, path) : searchHref(next);
    setSent(next);
    startTransition(() => {
      // Starting a search adds to the history, so Back goes to before it.
      // Changing it doesn't, so Back doesn't step through each word typed.
      if (current) router.replace(href, { scroll: false });
      else router.push(href, onLibrary ? { scroll: false } : undefined);
    });
  }

  function clear() {
    setValue("");
    search("");
    input.current?.focus();
  }

  return (
    <form
      role="search"
      className="relative max-w-md min-w-0 flex-1"
      onSubmit={(event) => {
        event.preventDefault();
        search(value);
      }}
    >
      {pending ? (
        <Loader2
          className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 animate-spin text-muted-foreground"
          aria-hidden
        />
      ) : (
        <Search
          className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden
        />
      )}
      <Input
        ref={input}
        type="search"
        name="q"
        value={value}
        placeholder="Search prompts…"
        aria-label="Search prompts"
        autoComplete="off"
        enterKeyHint="search"
        aria-keyshortcuts="/"
        maxLength={MAX_SEARCH_LENGTH}
        className="pr-8 pl-8 [&::-webkit-search-cancel-button]:appearance-none"
        onChange={(event) => {
          const text = event.target.value;
          setValue(text);
          window.clearTimeout(timer.current);
          timer.current = window.setTimeout(
            () => search(text),
            SEARCH_DELAY_MS,
          );
        }}
        onKeyDown={(event) => {
          if (event.key !== "Escape") return;
          event.preventDefault();
          if (value) clear();
          else input.current?.blur();
        }}
      />
      {value ? null : (
        <Kbd
          aria-hidden
          className="absolute top-1/2 right-2 hidden -translate-y-1/2 sm:inline-flex"
        >
          /
        </Kbd>
      )}
      {value ? (
        <button
          type="button"
          aria-label="Clear search"
          title="Clear search"
          className="absolute top-1/2 right-1 flex size-6 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
          // Keep the focus in the box.
          onMouseDown={(event) => event.preventDefault()}
          onClick={clear}
        >
          <X className="size-3.5" aria-hidden />
        </button>
      ) : null}
    </form>
  );
}
