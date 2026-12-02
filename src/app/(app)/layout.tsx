import { Suspense } from "react";

import { AppSidebar } from "@/components/app-shell/app-sidebar";
import { SkipLink } from "@/components/app-shell/skip-link";
import { TopBar } from "@/components/app-shell/top-bar";
import {
  SidebarCategories,
  SidebarCategoriesSkeleton,
} from "@/components/categories/sidebar-categories";
import { LibraryDnd } from "@/components/dnd/library-dnd";
import { SidebarSectionBoundary } from "@/components/errors/section-errors";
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
import {
  SidebarWorkspaces,
  SidebarWorkspacesSkeleton,
} from "@/components/workspaces/sidebar-workspaces";

// Every signed-in page lives in this route group and gets the app shell.
// The sign-in page is outside it, at src/app/sign-in.
//
// Signed-out visitors are redirected by src/proxy.ts. The shell itself doesn't
// read the session at the top level (that would hold up the whole page under
// Cache Components); the user menu, folders, workspaces, categories and tags
// do, each inside its own Suspense boundary, and each inside its own error
// boundary, so one that fails to load doesn't take the rest of the shell with
// it. A page that fails gets (app)/error.tsx, inside the shell.
/** The page content, after the sidebar and top bar. */
const CONTENT_ID = "content";

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    // Prompts in the page can be dragged onto folders in the sidebar, so drag
    // and drop covers the whole shell.
    <LibraryDnd>
      <SidebarProvider>
        <SkipLink targetId={CONTENT_ID} />
        {/* Keyboard shortcuts and the command palette, on every page. */}
        <ShortcutsProvider>
          <AppSidebar
            folders={
              <SidebarSectionBoundary title="Folders">
                <Suspense fallback={<SidebarFoldersSkeleton />}>
                  <SidebarFolders />
                </Suspense>
              </SidebarSectionBoundary>
            }
            workspaces={
              <SidebarSectionBoundary title="Workspaces">
                <Suspense fallback={<SidebarWorkspacesSkeleton />}>
                  <SidebarWorkspaces />
                </Suspense>
              </SidebarSectionBoundary>
            }
            categories={
              <SidebarSectionBoundary title="Categories">
                <Suspense fallback={<SidebarCategoriesSkeleton />}>
                  <SidebarCategories />
                </Suspense>
              </SidebarSectionBoundary>
            }
            tags={
              <SidebarSectionBoundary title="Tags">
                <Suspense fallback={<SidebarTagsSkeleton />}>
                  <SidebarTags />
                </Suspense>
              </SidebarSectionBoundary>
            }
          />
          <SidebarInset>
            <TopBar />
            {/* Where Skip to content goes. Focusable only from that link. */}
            <div
              id={CONTENT_ID}
              tabIndex={-1}
              className="flex flex-1 flex-col outline-none"
            >
              {children}
            </div>
          </SidebarInset>
        </ShortcutsProvider>
      </SidebarProvider>
    </LibraryDnd>
  );
}
