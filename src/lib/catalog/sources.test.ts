import { describe, expect, it } from "vitest";

import { CATALOG_SOURCES } from "./sources";

// Checks on the hand-written catalog file, so a typo fails here rather than
// in the daily sync.

describe("CATALOG_SOURCES", () => {
  it("gives every source a unique, lasting key", () => {
    const keys = CATALOG_SOURCES.map((source) => source.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const key of keys) expect(key).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  it("names repos and folders the way GitHub writes them", () => {
    for (const source of CATALOG_SOURCES) {
      expect(source.repo, source.key).toMatch(/^[\w.-]+\/[\w.-]+$/);
      expect(source.folders.length, source.key).toBeGreaterThan(0);
      expect(new Set(source.folders).size, source.key).toBe(
        source.folders.length,
      );
      for (const folder of source.folders) {
        expect(folder, source.key).toMatch(/^[^/].*[^/]$|^[^/]$/);
      }
      expect(source.author.url, source.key).toMatch(/^https:\/\//);
    }
  });

  it("approves license files by their full git blob SHA", () => {
    for (const source of CATALOG_SOURCES) {
      for (const [sha, license] of Object.entries(source.licenses)) {
        expect(sha, source.key).toMatch(/^[0-9a-f]{40}$/);
        // An SPDX id, such as "MIT" or "Apache-2.0", NOTICE or LINK_ONLY.
        expect(license, source.key).toMatch(
          /^(?:notice|link only|[A-Za-z0-9.+-]+)$/,
        );
      }
    }
  });

  it("writes tags in lowercase, one word or hyphenated", () => {
    for (const source of CATALOG_SOURCES) {
      const tags = [
        ...source.tags,
        ...Object.values(source.itemTags ?? {}).flat(),
      ];
      for (const tag of tags)
        expect(tag, source.key).toMatch(/^[a-z]+(-[a-z]+)*$/);
    }
  });
});
