import { describe, expect, it } from "vitest";

import {
  discoverHref,
  discoverSort,
  hasDiscoverFilters,
  parseDiscoverParams,
} from "./discover-params";

describe("parseDiscoverParams", () => {
  it("reads the search, tag and source", () => {
    expect(
      parseDiscoverParams({
        q: "  code   review ",
        tag: "planning",
        source: "mattpocock-skills",
      }),
    ).toEqual({
      search: "code review",
      tag: "planning",
      source: "mattpocock-skills",
    });
  });

  it("leaves out blank, missing and overlong values", () => {
    expect(parseDiscoverParams({})).toEqual({});
    expect(parseDiscoverParams({ q: "   ", tag: "", source: " " })).toEqual({});
    expect(parseDiscoverParams({ tag: "x".repeat(101) })).toEqual({});
  });

  it("takes the first of repeated values", () => {
    expect(parseDiscoverParams({ tag: ["coding", "writing"] })).toEqual({
      tag: "coding",
    });
  });

  it("reads the sort, leaving out Trending, the default", () => {
    expect(parseDiscoverParams({ sort: "stars" })).toEqual({ sort: "stars" });
    expect(parseDiscoverParams({ sort: "newest" })).toEqual({
      sort: "newest",
    });
    expect(parseDiscoverParams({ sort: "trending" })).toEqual({});
    expect(parseDiscoverParams({ sort: "random" })).toEqual({});
  });
});

describe("discoverSort", () => {
  it("is Trending unless the params say otherwise", () => {
    expect(discoverSort({})).toBe("trending");
    expect(discoverSort({ sort: "newest" })).toBe("newest");
  });
});

describe("hasDiscoverFilters", () => {
  it("is true for a search or either filter, not a sort", () => {
    expect(hasDiscoverFilters({})).toBe(false);
    expect(hasDiscoverFilters({ sort: "stars" })).toBe(false);
    expect(hasDiscoverFilters({ search: "tdd" })).toBe(true);
    expect(hasDiscoverFilters({ tag: "coding" })).toBe(true);
    expect(hasDiscoverFilters({ source: "anthropic-skills" })).toBe(true);
  });
});

describe("discoverHref", () => {
  it("puts what's set in the URL", () => {
    expect(discoverHref({})).toBe("/discover");
    expect(
      discoverHref({ search: "red green", tag: "testing", source: "a-b" }),
    ).toBe("/discover?q=red+green&tag=testing&source=a-b");
    expect(discoverHref({ sort: "newest" })).toBe("/discover?sort=newest");
  });

  it("reads back the same params", () => {
    const params = {
      search: "pdf & docx",
      tag: "documents",
      sort: "stars" as const,
    };
    const query = new URL(discoverHref(params), "http://x").searchParams;
    expect(parseDiscoverParams(Object.fromEntries(query))).toEqual(params);
  });
});
