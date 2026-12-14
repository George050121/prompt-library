import { CirclePlay, Star, TrendingUp } from "lucide-react";
import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import {
  type DiscoverParams,
  discoverHref,
} from "@/lib/catalog/discover-params";
import { pluralize } from "@/lib/format";
import { cn } from "@/lib/utils";

const compact = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 1,
});

/** A count of stars as it's shown on a card: "980", "1.2K", "34K". */
export function formatStars(count: number): string {
  return compact.format(count);
}

/** A repo's stars on GitHub: a star and "1.2K". Label it "Stars". */
export function Stars({
  count,
  className,
}: {
  count: number;
  className?: string;
}) {
  return (
    <span
      className={cn("inline-flex items-center gap-1 tabular-nums", className)}
      title={`${count.toLocaleString("en-US")} stars on GitHub`}
    >
      <Star className="size-3.5" aria-hidden />
      {formatStars(count)}
    </span>
  );
}

/**
 * How many people added an item to their library in the last 7 days, which
 * Trending counts: "3 adds this week".
 */
export function AddsThisWeek({
  count,
  className,
}: {
  count: number;
  className?: string;
}) {
  return (
    <span className={cn("inline-flex items-center gap-1", className)}>
      <TrendingUp className="size-3.5" aria-hidden />
      {pluralize(count, "add")} this week
    </span>
  );
}

/**
 * That an item has videos on how to use it (PRO-60): a play icon and
 * "Video", or "2 videos". Label it "Videos".
 */
export function VideoCount({
  count,
  className,
}: {
  count: number;
  className?: string;
}) {
  return (
    <span className={cn("inline-flex items-center gap-1", className)}>
      <CirclePlay className="size-3.5" aria-hidden />
      {count === 1 ? "Video" : pluralize(count, "video")}
    </span>
  );
}

/**
 * An item's workflow tags, each a link to Discover filtered by it. `params`
 * keeps the page's search and source in those links.
 */
export function WorkflowTags({
  tags,
  params = {},
}: {
  tags: string[];
  params?: DiscoverParams;
}) {
  if (tags.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-1" aria-label="Workflow tags">
      {tags.map((tag) => (
        <li key={tag}>
          <Badge
            variant="secondary"
            // Above a card's stretched link, so it gets the click.
            className="relative font-normal outline-none hover:bg-secondary/70 focus-visible:ring-[3px]"
            render={<Link href={discoverHref({ ...params, tag })} />}
          >
            {tag}
          </Badge>
        </li>
      ))}
    </ul>
  );
}
