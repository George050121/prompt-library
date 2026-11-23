// The history page's URL state: which version is open, which one it's
// compared with, and how the comparison is shown. Kept in the URL so a
// comparison can be bookmarked and shared, and survives a reload.

import type { PromptVersionSource } from "@/generated/prisma/enums";

export type HistoryView = "inline" | "split";

export type HistoryParams = {
  /** The version to open. Unset means the current one. */
  version?: number;
  /** The version to compare it with. Unset means no comparison. */
  compare?: number;
  view: HistoryView;
};

type SearchParams = Record<string, string | string[] | undefined>;

const first = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value[0] : value;

function versionNumber(value: string | string[] | undefined) {
  const text = first(value) ?? "";
  if (!/^\d{1,9}$/.test(text)) return undefined;
  const number = Number(text);
  return number > 0 ? number : undefined;
}

/** Reads `?version=`, `?compare=` and `?view=`, ignoring anything invalid. */
export function parseHistoryParams(searchParams: SearchParams): HistoryParams {
  return {
    version: versionNumber(searchParams.version),
    compare: versionNumber(searchParams.compare),
    view: first(searchParams.view) === "split" ? "split" : "inline",
  };
}

/** The history URL for a prompt, leaving out defaults. */
export function historyHref(
  promptId: string,
  { version, compare, view }: Partial<HistoryParams> = {},
): string {
  const params = new URLSearchParams();
  if (version !== undefined) params.set("version", String(version));
  if (compare !== undefined) params.set("compare", String(compare));
  if (view === "split") params.set("view", view);
  const query = params.toString();
  return `/prompts/${promptId}/history${query ? `?${query}` : ""}`;
}

/** How a version came about: "Created", "Edited", "Optimized" or "Restored". */
export function versionSourceLabel(
  source: PromptVersionSource,
  version: number,
): string {
  switch (source) {
    case "OPTIMIZED":
      return "Optimized";
    case "RESTORED":
      return "Restored";
    default:
      return version === 1 ? "Created" : "Edited";
  }
}
