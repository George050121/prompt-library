import { AppSidebar } from "@/components/app-shell/app-sidebar";
import { TopBar } from "@/components/app-shell/top-bar";
import type { ShellUser } from "@/components/app-shell/user-menu";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";

// Every signed-in page lives in this route group and gets the app shell.
// The sign-in page (PRO-4) will sit outside it.

// Placeholder until sign-in lands in PRO-4, which will pass the real user.
const guestUser: ShellUser = { name: "Guest" };

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset>
        <TopBar user={guestUser} />
        <div className="flex flex-1 flex-col">{children}</div>
      </SidebarInset>
    </SidebarProvider>
  );
}
