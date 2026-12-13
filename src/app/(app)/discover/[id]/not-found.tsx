import { Compass, SearchX } from "lucide-react";
import Link from "next/link";

import { EmptyState } from "@/components/empty-state";
import { buttonVariants } from "@/components/ui/button";

// A Discover entry that isn't there: its source dropped it, it left the
// catalog, or the link is wrong.
export default function CatalogItemNotFound() {
  return (
    <div className="flex flex-1 flex-col p-4 sm:p-6">
      <EmptyState
        icon={SearchX}
        heading="h1"
        title="This isn’t on Discover"
        description="Its source may have removed it, or the link may be wrong. Copies you added to your library are still there."
      >
        <Link href="/discover" className={buttonVariants()}>
          <Compass data-icon="inline-start" aria-hidden />
          Browse Discover
        </Link>
      </EmptyState>
    </div>
  );
}
