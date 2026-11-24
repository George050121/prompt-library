import { excerpt } from "@/lib/format";

// Searching the library: what the user typed as words to look for, and the
// words in a result that matched, to highlight them. Used on the server and in
// the browser. The matching itself is Postgres full-text search: see
// searchPrompts in src/lib/prompts/service.ts.

/** The longest search kept; the rest is ignored. */
export const MAX_SEARCH_LENGTH = 200;

/** At most this many words of a search are looked for. */
export const MAX_SEARCH_WORDS = 10;

// A word: letters and digits. Anything else (spaces, punctuation, symbols)
// separates words, as it does in Postgres's text search.
const WORD = /[\p{L}\p{N}]+/gu;

/**
 * A search as typed, tidied up: runs of spaces become one, and it's trimmed and
 * cut to the limit. Undefined when nothing is left.
 */
export function normalizeSearch(value: string | undefined): string | undefined {
  const tidy = value
    ?.replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_SEARCH_LENGTH)
    .trimEnd();
  return tidy || undefined;
}

/** The words to look for, lowercased, each once, in the order typed. */
export function searchWords(search: string): string[] {
  const words = search.toLowerCase().match(WORD) ?? [];
  return [...new Set(words)].slice(0, MAX_SEARCH_WORDS);
}

export type TextPart = { text: string; match: boolean };

/**
 * Text split into the words that match (from a search result's `matches`) and
 * the text around them, for highlighting.
 */
export function highlightParts(
  text: string,
  matches: ReadonlySet<string>,
): TextPart[] {
  const parts: TextPart[] = [];
  let last = 0;
  if (matches.size > 0) {
    for (const found of text.matchAll(WORD)) {
      if (!matches.has(found[0].toLowerCase())) continue;
      if (found.index > last) {
        parts.push({ text: text.slice(last, found.index), match: false });
      }
      parts.push({ text: found[0], match: true });
      last = found.index + found[0].length;
    }
  }
  if (last < text.length) parts.push({ text: text.slice(last), match: false });
  return parts;
}

/** Where the first matching word starts, or -1. */
function firstMatch(text: string, matches: ReadonlySet<string>): number {
  if (matches.size === 0) return -1;
  for (const found of text.matchAll(WORD)) {
    if (matches.has(found[0].toLowerCase())) return found.index;
  }
  return -1;
}

/**
 * The part of a text around its first matching word, for a search result's
 * preview: from the start if the match is near it, otherwise from a word a
 * little before it, after an ellipsis. Undefined if no word in it matches.
 */
export function matchSnippet(
  text: string,
  matches: ReadonlySet<string>,
  {
    maxLength = 280,
    context = 60,
  }: { maxLength?: number; context?: number } = {},
): string | undefined {
  const first = firstMatch(text, matches);
  if (first === -1) return undefined;
  if (first <= context) return excerpt(text, maxLength);
  // Start after the first space within `context` characters of the match, so
  // the snippet doesn't begin mid-word. With no space there, start at the match.
  const lead = text.slice(first - context, first);
  const space = lead.search(/\s/);
  const start = space === -1 ? first : first - context + space + 1;
  return `…${excerpt(text.slice(start), maxLength)}`;
}

/**
 * A search result's preview: the part of its body around the first match, or
 * of its description if only that matches. Undefined if neither matches (the
 * match is in the title or a tag).
 */
export function resultPreview(
  prompt: { body: string; description: string | null },
  matches: ReadonlySet<string>,
  options?: { maxLength?: number; context?: number },
): string | undefined {
  return (
    matchSnippet(prompt.body, matches, options) ??
    (prompt.description
      ? matchSnippet(prompt.description, matches, options)
      : undefined)
  );
}
