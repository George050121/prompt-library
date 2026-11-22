import { Library } from "lucide-react";
import type { Metadata } from "next";

import { EmptyState } from "@/components/empty-state";

export const metadata: Metadata = { title: "All prompts" };

// Placeholder library page. The real list view replaces the empty state in PRO-10.
export default function LibraryPage() {
  return (
    <div className="flex flex-1 flex-col gap-6 p-4 sm:p-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">All prompts</h1>
        <p className="text-sm text-muted-foreground">
          Everything in your library.
        </p>
      </div>
      <EmptyState
        icon={Library}
        title="Your library is empty"
        description="Prompts you save will show up here. Creating prompts is coming soon."
      />
    </div>
  );
}
