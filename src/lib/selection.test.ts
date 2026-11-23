import { describe, expect, it } from "vitest";

import { toggleSelection } from "./selection";

const ids = ["a", "b", "c", "d", "e"];
const sorted = (set: Set<string>) => [...set].sort();

describe("toggleSelection", () => {
  it("checks and unchecks one item", () => {
    const checked = toggleSelection(ids, new Set(), 1, {
      shift: false,
      anchor: null,
    });
    expect(sorted(checked)).toEqual(["b"]);
    expect(
      sorted(toggleSelection(ids, checked, 1, { shift: false, anchor: 1 })),
    ).toEqual([]);
  });

  it("checks a range with Shift, in either direction", () => {
    expect(
      sorted(
        toggleSelection(ids, new Set(["b"]), 3, { shift: true, anchor: 1 }),
      ),
    ).toEqual(["b", "c", "d"]);
    expect(
      sorted(
        toggleSelection(ids, new Set(["d"]), 0, { shift: true, anchor: 3 }),
      ),
    ).toEqual(["a", "b", "c", "d"]);
  });

  it("unchecks a range when the clicked item was checked", () => {
    expect(
      sorted(toggleSelection(ids, new Set(ids), 3, { shift: true, anchor: 1 })),
    ).toEqual(["a", "e"]);
  });

  it("only changes the clicked item without an earlier click", () => {
    expect(
      sorted(toggleSelection(ids, new Set(), 2, { shift: true, anchor: null })),
    ).toEqual(["c"]);
  });
});
