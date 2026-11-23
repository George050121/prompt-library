"use client";

import { BookOpen, Library, Plus, Star, Trash2 } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";

import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupAction,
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

// Tags are a placeholder until PRO-23 lands. The section shows an empty state
// for now.
const organizeSections = [
  { title: "Tags", empty: "No tags yet", addLabel: "New tag" },
];

// On phones the sidebar is a sheet over the page. Close it after following a link,
// otherwise it stays open on top of the page you just opened. No effect on desktop.
function useCloseMobileSidebar() {
  const { setOpenMobile } = useSidebar();
  return () => setOpenMobile(false);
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
  categories,
}: {
  /** The Folders section, rendered on the server (see SidebarFolders). */
  folders: React.ReactNode;
  /** The Categories section, rendered on the server (see SidebarCategories). */
  categories: React.ReactNode;
}) {
  const closeMobileSidebar = useCloseMobileSidebar();

  return (
    <Sidebar collapsible="icon">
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
        {categories}

        {organizeSections.map((section) => (
          // Hidden when the sidebar is collapsed to icons. In that mode shadcn moves each
          // group label up and makes it invisible, but it still catches clicks and would
          // cover the link above it (for example Favorites).
          <SidebarGroup
            key={section.title}
            className="group-data-[collapsible=icon]:hidden"
          >
            <SidebarGroupLabel>{section.title}</SidebarGroupLabel>
            <SidebarGroupAction
              title={`${section.addLabel} (coming soon)`}
              disabled
            >
              <Plus />
              <span className="sr-only">{section.addLabel}</span>
            </SidebarGroupAction>
            <SidebarGroupContent>
              <p className="px-2 py-1 text-xs text-sidebar-foreground/60 group-data-[collapsible=icon]:hidden">
                {section.empty}
              </p>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>

      <SidebarRail />
    </Sidebar>
  );
}
