import { Plus, Search } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";

import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { Skeleton } from "@/components/ui/skeleton";
import { requireUser } from "@/lib/session";

import { UserMenuBoundary } from "@/components/errors/section-errors";
import { PaletteButton } from "@/components/shortcuts/palette-button";

import { SearchBox } from "./search-box";
import { UserMenu } from "./user-menu";

// Reads the session, so it streams in behind the Suspense boundary below while the
// rest of the shell renders right away. Also redirects to /sign-in if the session
// cookie is present but no longer valid (the proxy only checks that it exists).
async function CurrentUserMenu() {
  const user = await requireUser();
  return <UserMenu user={user} />;
}

/** Stands in for the search box until it can read the URL. */
function SearchBoxSkeleton() {
  return (
    <div className="relative max-w-md min-w-0 flex-1" aria-hidden>
      <Search
        className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden
      />
      <Input
        type="search"
        placeholder="Search prompts…"
        tabIndex={-1}
        disabled
        className="pl-8 disabled:bg-transparent disabled:opacity-100 dark:disabled:bg-input/30"
      />
    </div>
  );
}

export function TopBar() {
  return (
    <header className="sticky top-0 z-10 flex h-14 shrink-0 items-center gap-2 border-b bg-background px-3 sm:px-4">
      <SidebarTrigger className="-ml-1" />
      <Separator
        orientation="vertical"
        className="mr-1 data-vertical:h-4 data-vertical:self-center"
      />

      {/* Reads the URL's search, so it renders behind a Suspense boundary. */}
      <Suspense fallback={<SearchBoxSkeleton />}>
        <SearchBox />
      </Suspense>

      <div className="ml-auto flex items-center gap-2">
        <PaletteButton />
        <Link
          href="/prompts/new"
          aria-label="New prompt"
          aria-keyshortcuts="N"
          className={buttonVariants()}
        >
          <Plus data-icon="inline-start" aria-hidden />
          <span className="hidden sm:inline">New prompt</span>
        </Link>
        <UserMenuBoundary>
          <Suspense fallback={<Skeleton className="size-8 rounded-full" />}>
            <CurrentUserMenu />
          </Suspense>
        </UserMenuBoundary>
      </div>
    </header>
  );
}
