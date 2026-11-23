// What changed between two versions of a prompt, line by line, with the
// changed words marked inside lines that were edited. Shaped for both the
// inline view (one column) and the side-by-side view (two columns).

import { diffArrays, diffWordsWithSpace } from "diff";

/** Part of a line. `changed` marks words added or removed within the line. */
export type Segment = { text: string; changed: boolean };

export type DiffLine = {
  kind: "same" | "added" | "removed";
  segments: Segment[];
  /** Line number in the older text (unset for added lines). */
  beforeNumber?: number;
  /** Line number in the newer text (unset for removed lines). */
  afterNumber?: number;
};

/** A row in the side-by-side view. An empty side means the line was added or removed. */
export type SplitRow = { before: DiffLine | null; after: DiffLine | null };

export type TextDiff = {
  /** For the inline view: removed lines come just before the lines that replaced them. */
  lines: DiffLine[];
  rows: SplitRow[];
  added: number;
  removed: number;
};

// Below this share of unchanged text (ignoring spaces), an edited line is
// shown as simply replaced: marking nearly every word would be noise.
const MIN_SHARED = 1 / 3;

const visibleLength = (text: string) => text.replace(/\s/g, "").length;

/**
 * The words of `before` and `after` that differ. When the two have little in
 * common, nothing is marked and the whole text counts as changed.
 */
export function diffWords(
  before: string,
  after: string,
): { before: Segment[]; after: Segment[] } {
  const changes = diffWordsWithSpace(before, after);
  const shared = changes
    .filter((change) => !change.added && !change.removed)
    .reduce((length, change) => length + visibleLength(change.value), 0);
  const longer = Math.max(visibleLength(before), visibleLength(after));
  if (longer > 0 && shared / longer < MIN_SHARED) {
    return {
      before: before ? [{ text: before, changed: false }] : [],
      after: after ? [{ text: after, changed: false }] : [],
    };
  }
  return {
    before: changes
      .filter((change) => !change.added)
      .map((change) => ({ text: change.value, changed: change.removed })),
    after: changes
      .filter((change) => !change.removed)
      .map((change) => ({ text: change.value, changed: change.added })),
  };
}

const whole = (text: string): Segment[] =>
  text ? [{ text, changed: false }] : [];

/** Compares two texts line by line. */
export function diffText(before: string, after: string): TextDiff {
  const lines: DiffLine[] = [];
  const rows: SplitRow[] = [];
  let beforeNumber = 1;
  let afterNumber = 1;
  let added = 0;
  let removed = 0;

  const changes = diffArrays(before.split("\n"), after.split("\n"));
  for (let index = 0; index < changes.length; index++) {
    const change = changes[index]!;
    if (!change.added && !change.removed) {
      for (const text of change.value) {
        const line: DiffLine = {
          kind: "same",
          segments: whole(text),
          beforeNumber: beforeNumber++,
          afterNumber: afterNumber++,
        };
        lines.push(line);
        rows.push({ before: line, after: line });
      }
      continue;
    }

    // A run of removed and added lines: pair them up as edited lines.
    const removedTexts: string[] = [];
    const addedTexts: string[] = [];
    for (; index < changes.length; index++) {
      const next = changes[index]!;
      if (next.removed) removedTexts.push(...next.value);
      else if (next.added) addedTexts.push(...next.value);
      else break;
    }
    index--;

    const removedLines: DiffLine[] = [];
    const addedLines: DiffLine[] = [];
    for (let i = 0; i < Math.max(removedTexts.length, addedTexts.length); i++) {
      const beforeText = removedTexts[i];
      const afterText = addedTexts[i];
      const words =
        beforeText !== undefined && afterText !== undefined
          ? diffWords(beforeText, afterText)
          : null;
      const beforeLine: DiffLine | null =
        beforeText === undefined
          ? null
          : {
              kind: "removed",
              segments: words?.before ?? whole(beforeText),
              beforeNumber: beforeNumber++,
            };
      const afterLine: DiffLine | null =
        afterText === undefined
          ? null
          : {
              kind: "added",
              segments: words?.after ?? whole(afterText),
              afterNumber: afterNumber++,
            };
      if (beforeLine) removedLines.push(beforeLine);
      if (afterLine) addedLines.push(afterLine);
      rows.push({ before: beforeLine, after: afterLine });
    }
    lines.push(...removedLines, ...addedLines);
    removed += removedLines.length;
    added += addedLines.length;
  }

  return { lines, rows, added, removed };
}
