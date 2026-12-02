import { pluralize } from "@/lib/format";
import type { ImportResult } from "@/lib/import-export/format";

// Kept apart from ./data.ts, so the browser gets this sentence without the
// text of every starter prompt.

/** What adding the starter prompts did, for a toast. */
export function starterSummary(result: ImportResult): string {
  const already = result.skipped + result.unchanged;
  if (result.created === 0) return "You already have all the starter prompts.";
  const added = `Added ${pluralize(result.created, "starter prompt")}`;
  if (already === 0) return `${added} to the Starter prompts folder.`;
  const others =
    already === 1
      ? "The other one was"
      : `The other ${already.toLocaleString("en-US")} were`;
  return `${added}. ${others} already in your library.`;
}
