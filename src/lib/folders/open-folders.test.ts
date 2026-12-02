import { describe, expect, it } from "vitest";

import {
  parseOpenFolders,
  replaceOpenFolders,
  serializeOpenFolders,
} from "./open-folders";

describe("open folders cookie", () => {
  it("round-trips folder IDs", () => {
    const ids = ["cmwtppryf0000w4mdktb3mst3", "seed-abc-folder-work-emails"];
    expect(parseOpenFolders(serializeOpenFolders(ids))).toEqual(ids);
  });

  it("is empty when there's no cookie", () => {
    expect(parseOpenFolders(undefined)).toEqual([]);
    expect(parseOpenFolders("")).toEqual([]);
  });

  it("skips anything that isn't a folder ID, and repeats", () => {
    expect(parseOpenFolders("a.b;c.<script>.a")).toEqual(["a"]);
    expect(serializeOpenFolders(["a", "b c", "a", "d"])).toBe("a.d");
  });

  it("drops the oldest folders when it gets too long", () => {
    const ids = Array.from(
      { length: 200 },
      (_, i) => `folder-${String(i).padStart(20, "0")}`,
    );
    const value = serializeOpenFolders(ids);
    expect(value.length).toBeLessThanOrEqual(3000);
    const kept = parseOpenFolders(value);
    expect(kept.at(-1)).toBe(ids.at(-1));
    expect(kept).not.toContain(ids[0]);
  });
});

describe("replaceOpenFolders", () => {
  it("replaces one tree's open folders, keeping the others'", () => {
    // Own folders a and b, and a workspace's x, were open.
    const saved = ["a", "x", "b"];
    // The own tree has a, b and c, and now only c is open.
    expect(replaceOpenFolders(saved, ["a", "b", "c"], ["c"])).toEqual([
      "x",
      "c",
    ]);
  });

  it("forgets open folders that are gone", () => {
    // gone was open in this tree and has been deleted since.
    expect(replaceOpenFolders(["gone", "x"], ["a", "gone"], [])).toEqual(["x"]);
  });
});
