import { Suspense } from "react";

import { AppSidebar } from "@/components/app-shell/app-sidebar";
import { TopBar } from "@/components/app-shell/top-bar";
import {
  SidebarFolders,
  SidebarFoldersSkeleton,
} from "@/components/folders/sidebar-folders";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";

// Every signed-in page lives in this route group and gets the app shell.
// The sign-in page is outside it, at src/app/sign-in.
//
// Signed-out visitors are redirected by src/proxy.ts. The shell itself doesn't
// read the session at the top level (that would hold up the whole page under
// Cache Components); the user menu and the folder tree do, each inside its own
// Suspense boundary.
export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <SidebarProvider>
      <AppSidebar
        folders={
          <Suspense fallback={<SidebarFoldersSkeleton />}>
            <SidebarFolders />
          </Suspense>
        }
      />
      <SidebarInset>
        <TopBar />
        <div className="flex flex-1 flex-col">{children}</div>
      </SidebarInset>
    </SidebarProvider>
  );
}
