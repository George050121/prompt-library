import { describe, expect, it } from "vitest";

import {
  exportFileName,
  exportHref,
  type ImportResult,
  importSummary,
} from "./format";
import { safeFileName } from "./markdown-zip";

const day = new Date("2026-11-30T12:00:00Z");

describe("exportFileName", () => {
  it("names the library or folder and the day", () => {
    expect(exportFileName("json", null, day)).toBe(
      "prompt-library-2026-11-30.json",
    );
    expect(exportFileName("markdown", "Café Emails!", day)).toBe(
      "prompt-library-cafe-emails-2026-11-30.zip",
    );
    expect(exportFileName("markdown", "✨", day)).toBe(
      "prompt-library-2026-11-30.zip",
    );
  });

  it("says when it's Claude Code commands", () => {
    expect(exportFileName("claude-code", null, day)).toBe(
      "prompt-library-claude-code-2026-11-30.zip",
    );
    expect(exportFileName("claude-code", "Code review", day)).toBe(
      "prompt-library-claude-code-code-review-2026-11-30.zip",
    );
  });
});

describe("exportHref", () => {
  it("links to the export route", () => {
    expect(exportHref("json")).toBe("/api/export?type=json");
    expect(exportHref("markdown", "f1")).toBe(
      "/api/export?type=markdown&folder=f1",
    );
  });
});

describe("safeFileName", () => {
  it("replaces characters file systems reserve", () => {
    expect(safeFileName('a/b\\c: "d"?')).toBe("a-b-c- -d--");
    expect(safeFileName("  ..hidden.  ")).toBe("hidden");
    expect(safeFileName("...")).toBe("Untitled");
    expect(safeFileName("CON")).toBe("CON-");
    expect(safeFileName("x".repeat(100))).toHaveLength(80);
  });
});

const none: ImportResult = {
  created: 0,
  renamed: 0,
  replaced: 0,
  unchanged: 0,
  skipped: 0,
  folders: 0,
  categories: 0,
  tags: 0,
};

describe("importSummary", () => {
  it("says what was imported", () => {
    expect(importSummary({ ...none, created: 3, renamed: 1 })).toBe(
      "Imported 3 prompts. One was given a number, as its title was taken.",
    );
    expect(
      importSummary({
        ...none,
        created: 1,
        replaced: 2,
        skipped: 1,
        unchanged: 1,
      }),
    ).toBe(
      "Imported 1 prompt. Replaced 2 prompts. 2 prompts were already in your library.",
    );
  });

  it("says what was added when no prompts were", () => {
    expect(importSummary({ ...none, folders: 2, categories: 1, tags: 3 })).toBe(
      "Added 2 folders, 1 category and 3 tags.",
    );
    expect(importSummary({ ...none, skipped: 1 })).toBe(
      "Nothing new to import. 1 prompt was already in your library.",
    );
  });
});
