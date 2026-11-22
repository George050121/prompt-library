import { Plus, Search } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { SidebarTrigger } from "@/components/ui/sidebar";

import { type ShellUser, UserMenu } from "./user-menu";

export function TopBar({ user }: { user: ShellUser }) {
  return (
    <header className="sticky top-0 z-10 flex h-14 shrink-0 items-center gap-2 border-b bg-background px-3 sm:px-4">
      <SidebarTrigger className="-ml-1" />
      <Separator
        orientation="vertical"
        className="mr-1 data-vertical:h-4 data-vertical:self-center"
      />

      {/* Search is wired up in PRO-25. */}
      <div className="relative max-w-md min-w-0 flex-1">
        <Search
          className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden
        />
        <Input
          type="search"
          placeholder="Search prompts…"
          aria-label="Search prompts"
          title="Search is coming soon"
          disabled
          className="pl-8"
        />
      </div>

      <div className="ml-auto flex items-center gap-2">
        {/* Creating prompts arrives in PRO-11. */}
        <Button disabled title="Coming soon" aria-label="New prompt">
          <Plus data-icon="inline-start" aria-hidden />
          <span className="hidden sm:inline">New prompt</span>
        </Button>
        <UserMenu user={user} />
      </div>
    </header>
  );
}
