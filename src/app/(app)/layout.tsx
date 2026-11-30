import { Suspense } from "react";

import { AppSidebar } from "@/components/app-shell/app-sidebar";
import { TopBar } from "@/components/app-shell/top-bar";
import {
  SidebarCategories,
  SidebarCategoriesSkeleton,
} from "@/components/categories/sidebar-categories";
import { LibraryDnd } from "@/components/dnd/library-dnd";
import {
  SidebarFolders,
  SidebarFoldersSkeleton,
} from "@/components/folders/sidebar-folders";
import { ShortcutsProvider } from "@/components/shortcuts/shortcuts-provider";
import {
  SidebarTags,
  SidebarTagsSkeleton,
} from "@/components/tags/sidebar-tags";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";

// Every signed-in page lives in this route group and gets the app shell.
// The sign-in page is outside it, at src/app/sign-in.
//
// Signed-out visitors are redirected by src/proxy.ts. The shell itself doesn't
// read the session at the top level (that would hold up the whole page under
// Cache Components); the user menu, folders, categories and tags do, each
// inside its own Suspense boundary.
export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    // Prompts in the page can be dragged onto folders in the sidebar, so drag
    // and drop covers the whole shell.
    <LibraryDnd>
      <SidebarProvider>
        {/* Keyboard shortcuts and the command palette, on every page. */}
        <ShortcutsProvider>
          <AppSidebar
            folders={
              <Suspense fallback={<SidebarFoldersSkeleton />}>
                <SidebarFolders />
              </Suspense>
            }
            categories={
              <Suspense fallback={<SidebarCategoriesSkeleton />}>
                <SidebarCategories />
              </Suspense>
            }
            tags={
              <Suspense fallback={<SidebarTagsSkeleton />}>
                <SidebarTags />
              </Suspense>
            }
          />
          <SidebarInset>
            <TopBar />
            <div className="flex flex-1 flex-col">{children}</div>
          </SidebarInset>
        </ShortcutsProvider>
      </SidebarProvider>
    </LibraryDnd>
  );
}
