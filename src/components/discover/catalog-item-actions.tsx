"use client";

import { BookCopy, Download, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { startTransition, useState, useTransition } from "react";
import { toast } from "sonner";

import { DownloadLink } from "@/components/import-export/export-link";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  type AddToLibraryResult,
  addCatalogItemToMyLibraryAction,
} from "@/lib/catalog/actions";
import { shorten } from "@/lib/format";

type Failure = Extract<AddToLibraryResult, { ok: false }>["error"];

const FAILURES: Record<Failure, string> = {
  not_found: "This skill is no longer on Discover.",
  link_only:
    "This skill’s license doesn’t let Prompt Library copy it. Get it from its source.",
  too_long:
    "This skill is too long to be a prompt. Export it as a Claude Code skill instead.",
};

const OFFLINE =
  "Couldn’t add it to your library. Check your connection and try again.";

/**
 * Add to my library and Export as Claude Code skill, on the page of a
 * Discover item whose text may be copied. Adding opens the new prompt.
 */
export function CatalogItemActions({
  item,
}: {
  item: {
    id: string;
    name: string;
    /** Its command in Claude Code, such as "grill-me". */
    skillName: string;
  };
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [adding, startAdd] = useTransition();

  function add() {
    setError(null);
    startAdd(async () => {
      let result: AddToLibraryResult;
      try {
        result = await addCatalogItemToMyLibraryAction(item.id);
      } catch {
        setError(OFFLINE);
        return;
      }
      if (!result.ok) {
        setError(FAILURES[result.error]);
        return;
      }
      const copyId = result.data.id;
      toast.success(`Added “${shorten(item.name)}” to your library`);
      // Updates after an await need their own transition.
      startTransition(() => router.push(`/prompts/${copyId}`));
    });
  }

  return (
    <div className="flex flex-col items-start gap-2 sm:items-end">
      <div className="flex flex-wrap gap-2">
        <Button onClick={add} disabled={adding}>
          {adding ? (
            <Loader2
              className="animate-spin"
              data-icon="inline-start"
              aria-hidden
            />
          ) : (
            <BookCopy data-icon="inline-start" aria-hidden />
          )}
          Add to my library
        </Button>
        <DownloadLink
          href={`/api/discover/${encodeURIComponent(item.id)}/skill`}
          fallbackName={`${item.skillName}.zip`}
          nextStep={`Unzip it at the top of a repository. In Claude Code there, type /${item.skillName} to run it.`}
          className={buttonVariants({ variant: "outline" })}
        >
          <Download data-icon="inline-start" aria-hidden />
          Export as Claude Code skill
        </DownloadLink>
      </div>
      <p role="status" className="text-sm text-muted-foreground empty:hidden">
        {adding ? "Adding…" : ""}
      </p>
      {error ? (
        <p
          role="alert"
          className="max-w-xs text-sm text-destructive sm:text-right"
        >
          {error}
        </p>
      ) : null}
    </div>
  );
}
