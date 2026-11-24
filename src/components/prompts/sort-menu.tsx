"use client";

import { ArrowDownUp, ChevronDown } from "lucide-react";
import { useRouter } from "next/navigation";
import { useOptimistic, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { setLibrarySortAction } from "@/lib/prompts/actions";
import { PROMPT_SORTS, type PromptSort } from "@/lib/prompts/schemas";

export const SORT_LABELS: Record<PromptSort, string> = {
  updated: "Last updated",
  created: "Date created",
  title: "Title",
  "most-used": "Most used",
  "recently-used": "Recently used",
};

/**
 * How a list of prompts is sorted. Choosing a sort puts it in the URL (back
 * on the first page) and remembers it, so lists opened without a sort in the
 * URL use it next time. The menu shows the new sort at once, while the list
 * loads.
 */
export function SortMenu({
  sort,
  hrefs,
}: {
  /** The list's sort: the URL's, or the one the user chose last. */
  sort: PromptSort;
  /** The list's URL with each sort. */
  hrefs: Record<PromptSort, string>;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [shown, setShown] = useOptimistic(sort);

  function choose(next: PromptSort) {
    startTransition(() => {
      setShown(next);
      router.push(hrefs[next], { scroll: false });
    });
    // Saved behind the new list, which goes by the URL and doesn't wait for it.
    const forgotten = () =>
      toast.error("Couldn't save this sort for next time. Try again.");
    setLibrarySortAction(next).then((result) => {
      if (!result.ok) forgotten();
    }, forgotten);
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="outline" size="sm" />}
        aria-label={`Sort: ${SORT_LABELS[shown]}`}
        aria-busy={pending || undefined}
      >
        <ArrowDownUp data-icon="inline-start" aria-hidden />
        {SORT_LABELS[shown]}
        <ChevronDown data-icon="inline-end" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Sort by</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={shown}
            onValueChange={(value: PromptSort) => choose(value)}
          >
            {PROMPT_SORTS.map((value) => (
              <DropdownMenuRadioItem key={value} value={value} closeOnClick>
                {SORT_LABELS[value]}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
