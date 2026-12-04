import { isClaudeSetUp } from "@/lib/ai/claude";
import { getMyGetStartedState } from "@/lib/get-started/queries";
import {
  hasFilters,
  parseLibraryFilters,
  parseLibrarySearch,
} from "@/lib/library-params";

import { GetStartedCard } from "./get-started-card";

type SearchParams = Record<string, string | string[] | undefined>;

/**
 * The Get started guide at the top of All prompts, unless the user hid it.
 * It stays out of the way of a search or filters. Reads the session and the
 * URL, so it must sit inside <Suspense>.
 */
export async function GetStartedGuide({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const [query, state] = await Promise.all([
    searchParams,
    getMyGetStartedState(),
  ]);
  if (state.hidden) return null;
  if (
    parseLibrarySearch(query) !== undefined ||
    hasFilters(parseLibraryFilters(query))
  ) {
    return null;
  }
  return (
    <GetStartedCard
      done={state.done}
      tryPrompt={state.tryPrompt}
      claudeReady={isClaudeSetUp()}
    />
  );
}
