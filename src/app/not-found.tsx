import { SearchX } from "lucide-react";
import type { Metadata } from "next";

import { AllPromptsLink, EmptyState } from "@/components/empty-state";

export const metadata: Metadata = { title: "Page not found" };

// Shown for an address that isn't a page of the app. It renders outside the
// app shell, so it stands alone. Missing prompts, folders and so on inside the
// shell get (app)/not-found.tsx instead.
export default function NotFound() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center p-4 sm:p-6">
      <div className="flex w-full max-w-lg flex-col">
        <EmptyState
          icon={SearchX}
          heading="h1"
          title="Page not found"
          description="There’s nothing at this address. Check the link, or go back to your library."
        >
          <AllPromptsLink primary />
        </EmptyState>
      </div>
    </main>
  );
}
