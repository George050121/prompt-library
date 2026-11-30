import type { HistoryView } from "@/lib/prompts/history-params";

// URLs for reviewing a suggestion. The review screen opens side by side;
// `?view=inline` switches to the inline view, so the choice survives a reload.

/** The review screen for an optimization run. */
export function optimizationHref(
  promptId: string,
  runId: string,
  view: HistoryView = "split",
): string {
  const path = `/prompts/${promptId}/optimizations/${runId}`;
  return view === "inline" ? `${path}?view=inline` : path;
}

/** Reads `?view=`, ignoring anything invalid. */
export function parseReviewView(
  value: string | string[] | undefined,
): HistoryView {
  return (Array.isArray(value) ? value[0] : value) === "inline"
    ? "inline"
    : "split";
}

/** The editor, starting from a suggestion's text. Saving accepts it. */
export function editSuggestionHref(promptId: string, runId: string): string {
  return `/prompts/${promptId}/edit?optimization=${encodeURIComponent(runId)}`;
}
