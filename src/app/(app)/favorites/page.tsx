import { Star } from "lucide-react";
import type { Metadata } from "next";

import { EmptyState } from "@/components/empty-state";

export const metadata: Metadata = { title: "Favorites" };

// Placeholder. Starring prompts arrives in PRO-26.
export default function FavoritesPage() {
  return (
    <div className="flex flex-1 flex-col gap-6 p-4 sm:p-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Favorites</h1>
        <p className="text-sm text-muted-foreground">
          The prompts you use most, one click away.
        </p>
      </div>
      <EmptyState
        icon={Star}
        title="No favorites yet"
        description="Star a prompt to keep it here."
      />
    </div>
  );
}
