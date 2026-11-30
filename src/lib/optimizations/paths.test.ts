import { describe, expect, it } from "vitest";

import { editSuggestionHref, optimizationHref, parseReviewView } from "./paths";

describe("optimizationHref", () => {
  it("leaves out the default side-by-side view", () => {
    expect(optimizationHref("p1", "r1")).toBe("/prompts/p1/optimizations/r1");
    expect(optimizationHref("p1", "r1", "inline")).toBe(
      "/prompts/p1/optimizations/r1?view=inline",
    );
  });
});

describe("parseReviewView", () => {
  it("reads the view, side by side unless it's inline", () => {
    expect(parseReviewView("inline")).toBe("inline");
    expect(parseReviewView(["inline", "split"])).toBe("inline");
    expect(parseReviewView(undefined)).toBe("split");
    expect(parseReviewView("sideways")).toBe("split");
  });
});

describe("editSuggestionHref", () => {
  it("opens the editor on the suggestion", () => {
    expect(editSuggestionHref("p1", "r1")).toBe(
      "/prompts/p1/edit?optimization=r1",
    );
  });
});
