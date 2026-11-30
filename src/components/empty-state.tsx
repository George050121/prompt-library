import { Library, type LucideIcon } from "lucide-react";
import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";

/**
 * A centered message for a page or list with nothing to show: no prompts yet,
 * no search results, not found, or an error. Pass the next step as children.
 */
export function EmptyState({
  icon: Icon,
  title,
  description,
  heading: Heading = "h2",
  children,
}: {
  icon: LucideIcon;
  title: string;
  description?: string;
  /** "h1" when the message is the whole page, such as "not found". */
  heading?: "h1" | "h2";
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 rounded-xl border border-dashed p-10 text-center">
      <div className="flex size-12 items-center justify-center rounded-xl bg-muted">
        <Icon className="size-6 text-muted-foreground" aria-hidden />
      </div>
      <div className="space-y-1">
        <Heading className="text-base font-medium">{title}</Heading>
        {description ? (
          <p className="max-w-sm text-sm text-muted-foreground">
            {description}
          </p>
        ) : null}
      </div>
      {children}
    </div>
  );
}

/** The usual next step from an empty page: back to the whole library. */
export function AllPromptsLink({ primary = false }: { primary?: boolean }) {
  return (
    <Link
      href="/"
      className={buttonVariants({ variant: primary ? "default" : "outline" })}
    >
      <Library data-icon="inline-start" aria-hidden />
      All prompts
    </Link>
  );
}
