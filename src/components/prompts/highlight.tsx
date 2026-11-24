import { highlightParts } from "@/lib/search";

/**
 * Text with the words that matched a search marked, or the text as it is when
 * there's no search.
 */
export function Highlight({
  text,
  matches,
}: {
  text: string;
  /** A search result's matching words, lowercased. */
  matches?: ReadonlySet<string>;
}) {
  if (!matches?.size) return text;
  return (
    <>
      {highlightParts(text, matches).map((part, index) =>
        part.match ? (
          <mark
            // The parts of a text never change order.
            key={index}
            className="rounded-[2px] bg-yellow-200/80 text-foreground dark:bg-yellow-400/30"
          >
            {part.text}
          </mark>
        ) : (
          part.text
        ),
      )}
    </>
  );
}
