import { describe, expect, it } from "vitest";

import { type DiffLine, diffText, diffWords } from "./diff";

const show = (line: DiffLine | null) =>
  line
    ? `${{ same: " ", added: "+", removed: "-" }[line.kind]}${line.segments
        .map((segment) =>
          segment.changed ? `[${segment.text}]` : segment.text,
        )
        .join("")}`
    : "";

describe("diffText", () => {
  it("finds nothing to show between identical texts", () => {
    const diff = diffText("One\nTwo", "One\nTwo");
    expect(diff.lines.map(show)).toEqual([" One", " Two"]);
    expect(diff).toMatchObject({ added: 0, removed: 0 });
  });

  it("marks added and removed lines, with the changed words in edited lines", () => {
    const diff = diffText(
      "Write a summary.\nKeep it short.\nUse bullets.",
      "Write a summary.\nKeep it very short.\nEnd with a question.\nUse bullets.",
    );

    expect(diff.lines.map(show)).toEqual([
      " Write a summary.",
      "-Keep it short.",
      "+Keep it [very ]short.",
      "+End with a question.",
      " Use bullets.",
    ]);
    expect(diff).toMatchObject({ added: 2, removed: 1 });
  });

  it("lines up edited lines side by side, leaving a gap for added ones", () => {
    const diff = diffText("A\nB\nC", "A\nB2\nX\nC");

    expect(diff.rows.map((row) => [show(row.before), show(row.after)])).toEqual(
      [
        [" A", " A"],
        // Nothing in common, so no words are marked.
        ["-B", "+B2"],
        ["", "+X"],
        [" C", " C"],
      ],
    );
  });

  it("numbers lines in each text", () => {
    const diff = diffText("A\nB", "B\nC");

    expect(
      diff.lines.map((line) => [line.beforeNumber, line.afterNumber]),
    ).toEqual([
      [1, undefined],
      [2, 1],
      [undefined, 2],
    ]);
  });

  it("treats a removed line as removed, with nothing to pair it with", () => {
    const diff = diffText("Keep\nDrop this", "Keep");

    expect(diff.lines.map(show)).toEqual([" Keep", "-Drop this"]);
    expect(diff.rows.at(-1)).toMatchObject({ after: null });
  });
});

describe("diffWords", () => {
  it("marks only the words that changed", () => {
    const words = diffWords("Tone: friendly", "Tone: formal");
    expect(words.before).toEqual([
      { text: "Tone: ", changed: false },
      { text: "friendly", changed: true },
    ]);
    expect(words.after).toEqual([
      { text: "Tone: ", changed: false },
      { text: "formal", changed: true },
    ]);
  });

  it("doesn't mark words when the texts have little in common", () => {
    expect(diffWords("Summarize the notes", "Write a poem")).toEqual({
      before: [{ text: "Summarize the notes", changed: false }],
      after: [{ text: "Write a poem", changed: false }],
    });
  });
});
