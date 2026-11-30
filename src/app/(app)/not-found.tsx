import { SearchX, Trash2 } from "lucide-react";
import Link from "next/link";

import { AllPromptsLink, EmptyState } from "@/components/empty-state";
import { buttonVariants } from "@/components/ui/button";

// Shown inside the app shell when a prompt, folder, category, tag or
// optimization doesn't exist or isn't the signed-in user's.
export default function AppNotFound() {
  return (
    <div className="flex flex-1 flex-col p-4 sm:p-6">
      <EmptyState
        icon={SearchX}
        heading="h1"
        title="We couldn’t find that"
        description="It may have been deleted, or the link may be wrong. Deleted prompts stay in the trash for a while."
      >
        <div className="flex flex-wrap justify-center gap-2">
          <AllPromptsLink primary />
          <Link
            href="/trash"
            className={buttonVariants({ variant: "outline" })}
          >
            <Trash2 data-icon="inline-start" aria-hidden />
            Open the trash
          </Link>
        </div>
      </EmptyState>
    </div>
  );
}
