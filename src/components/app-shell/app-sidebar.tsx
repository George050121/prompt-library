"use client";

import { BookOpen, Compass, Library, Star, Trash2 } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";

import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar";

const libraryLinks = [
  { title: "All prompts", href: "/", icon: Library },
  { title: "Favorites", href: "/favorites", icon: Star },
  { title: "Trash", href: "/trash", icon: Trash2 },
];

// On phones the sidebar is a sheet over the page. Close it after following a link,
// otherwise it stays open on top of the page you just opened. No effect on desktop.
function useCloseMobileSidebar() {
  const { setOpenMobile } = useSidebar();
  return () => setOpenMobile(false);
}

/** Discover, and its entries' pages under /discover/. */
const DISCOVER = "/discover";

function DiscoverLink({ pathname }: { pathname: string | null }) {
  const closeMobileSidebar = useCloseMobileSidebar();
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        render={<Link href={DISCOVER} />}
        isActive={
          pathname === DISCOVER || !!pathname?.startsWith(`${DISCOVER}/`)
        }
        tooltip="Discover"
        onClick={closeMobileSidebar}
      >
        <Compass />
        <span>Discover</span>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

function ActiveDiscoverLink() {
  return <DiscoverLink pathname={usePathname()} />;
}

function LibraryLinks({ pathname }: { pathname: string | null }) {
  const closeMobileSidebar = useCloseMobileSidebar();
  return libraryLinks.map((link) => (
    <SidebarMenuItem key={link.href}>
      <SidebarMenuButton
        render={<Link href={link.href} />}
        isActive={pathname === link.href}
        tooltip={link.title}
        onClick={closeMobileSidebar}
      >
        <link.icon />
        <span>{link.title}</span>
      </SidebarMenuButton>
    </SidebarMenuItem>
  ));
}

// The current path is only known at request time on dynamic routes such as
// /prompts/[id]. Under Cache Components, reading it outside <Suspense> blocks
// prerendering, so only the highlight streams in; the links themselves are static.
function ActiveLibraryLinks() {
  return <LibraryLinks pathname={usePathname()} />;
}

export function AppSidebar({
  folders,
  workspaces,
  categories,
  tags,
}: {
  /** The Folders section, rendered on the server (see SidebarFolders). */
  folders: React.ReactNode;
  /** The Workspaces section, rendered on the server (see SidebarWorkspaces). */
  workspaces: React.ReactNode;
  /** The Categories section, rendered on the server (see SidebarCategories). */
  categories: React.ReactNode;
  /** The Tags section, rendered on the server (see SidebarTags). */
  tags: React.ReactNode;
}) {
  const closeMobileSidebar = useCloseMobileSidebar();

  return (
    <Sidebar collapsible="icon">
      {/* One landmark for the whole sidebar, so screen reader users can jump
          to it, or past it, like the page's main content. */}
      <nav aria-label="Main" className="flex min-h-0 flex-1 flex-col">
        <SidebarHeader>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton
                size="lg"
                render={<Link href="/" />}
                tooltip="Prompt Library"
                onClick={closeMobileSidebar}
              >
                <div className="flex aspect-square size-8 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
                  <BookOpen className="size-4" />
                </div>
                <span className="truncate font-semibold">Prompt Library</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarHeader>

        <SidebarContent>
          {/* Popular skills and prompts to take, outside the user's library. */}
          <SidebarGroup>
            <SidebarGroupContent>
              <SidebarMenu>
                <Suspense fallback={<DiscoverLink pathname={null} />}>
                  <ActiveDiscoverLink />
                </Suspense>
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>

          <SidebarGroup>
            <SidebarGroupLabel>Library</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                <Suspense fallback={<LibraryLinks pathname={null} />}>
                  <ActiveLibraryLinks />
                </Suspense>
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>

          {folders}
          {workspaces}
          {categories}

          {tags}
        </SidebarContent>
      </nav>

      <SidebarRail />
    </Sidebar>
  );
}
