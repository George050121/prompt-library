import { Columns2, Rows3 } from "lucide-react";
import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import type { HistoryView } from "@/lib/prompts/history-params";
import { cn } from "@/lib/utils";

const views: { value: HistoryView; label: string; icon: typeof Rows3 }[] = [
  { value: "inline", label: "Inline", icon: Rows3 },
  { value: "split", label: "Side by side", icon: Columns2 },
];

/**
 * Switches a comparison between inline and side by side, through links so
 * the choice lives in the URL. Side by side needs room, so small screens
 * always show changes inline and don't get the toggle.
 */
export function DiffViewToggle({
  view,
  hrefs,
}: {
  view: HistoryView;
  /** Where each choice goes. */
  hrefs: Record<HistoryView, string>;
}) {
  return (
    <div
      role="group"
      aria-label="Show changes"
      className="inline-flex rounded-lg border p-0.5 max-md:hidden"
    >
      {views.map(({ value, label, icon: Icon }) => {
        const active = view === value;
        return (
          <Link
            key={value}
            href={hrefs[value]}
            scroll={false}
            aria-current={active ? "true" : undefined}
            className={cn(
              buttonVariants({
                variant: active ? "secondary" : "ghost",
                size: "sm",
              }),
              "rounded-md",
            )}
          >
            <Icon data-icon="inline-start" aria-hidden />
            {label}
          </Link>
        );
      })}
    </div>
  );
}
