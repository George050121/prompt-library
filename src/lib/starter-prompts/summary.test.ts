import { describe, expect, it } from "vitest";

import type { ImportResult } from "@/lib/import-export/format";

import { starterSummary } from "./summary";

const result = (counts: Partial<ImportResult>): ImportResult => ({
  created: 0,
  renamed: 0,
  replaced: 0,
  unchanged: 0,
  skipped: 0,
  folders: 0,
  categories: 0,
  tags: 0,
  ...counts,
});

describe("starterSummary", () => {
  it("says where a first add put them", () => {
    expect(starterSummary(result({ created: 24, folders: 7 }))).toBe(
      "Added 24 starter prompts to the Starter prompts folder.",
    );
  });

  it("counts the ones already in the library", () => {
    expect(starterSummary(result({ created: 3, skipped: 21 }))).toBe(
      "Added 3 starter prompts. The other 21 were already in your library.",
    );
    expect(starterSummary(result({ created: 1, skipped: 1 }))).toBe(
      "Added 1 starter prompt. The other one was already in your library.",
    );
  });

  it("says when there's nothing to add", () => {
    expect(starterSummary(result({ skipped: 24 }))).toBe(
      "You already have all the starter prompts.",
    );
  });
});
