import { describe, expect, it } from "vitest";

import {
  historyHref,
  parseHistoryParams,
  versionSourceLabel,
} from "./history-params";

describe("parseHistoryParams", () => {
  it("reads the version, comparison and view", () => {
    expect(
      parseHistoryParams({ version: "3", compare: "1", view: "split" }),
    ).toEqual({ version: 3, compare: 1, view: "split" });
  });

  it("ignores anything that isn't a version number or a view", () => {
    for (const bad of ["0", "-2", "1.5", "abc", "", "1e3", "9999999999"]) {
      expect(parseHistoryParams({ version: bad, compare: bad })).toEqual({
        version: undefined,
        compare: undefined,
        view: "inline",
      });
    }
    expect(parseHistoryParams({ view: "grid" }).view).toBe("inline");
  });

  it("uses the first value when one is repeated", () => {
    expect(parseHistoryParams({ version: ["2", "5"] }).version).toBe(2);
  });
});

describe("historyHref", () => {
  it("leaves out what isn't set and the default view", () => {
    expect(historyHref("p1")).toBe("/prompts/p1/history");
    expect(historyHref("p1", { version: 2, view: "inline" })).toBe(
      "/prompts/p1/history?version=2",
    );
    expect(historyHref("p1", { version: 4, compare: 3, view: "split" })).toBe(
      "/prompts/p1/history?version=4&compare=3&view=split",
    );
  });
});

describe("versionSourceLabel", () => {
  it("says how a version came about", () => {
    expect(versionSourceLabel("MANUAL", 1)).toBe("Created");
    expect(versionSourceLabel("MANUAL", 2)).toBe("Edited");
    expect(versionSourceLabel("OPTIMIZED", 3)).toBe("Optimized");
    expect(versionSourceLabel("RESTORED", 4)).toBe("Restored");
  });
});
