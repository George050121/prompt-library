import { describe, expect, it } from "vitest";

import { CATALOG_SOURCES } from "./sources";
import { catalogVideo, parseVideoUrl } from "./videos";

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

  it("lists videos the player can play, each once per skill", () => {
    for (const source of CATALOG_SOURCES) {
      for (const [folder, videos] of Object.entries(source.itemVideos ?? {})) {
        const where = `${source.key}/${folder}`;
        expect(folder, where).toMatch(/^[^/]+$/);
        expect(videos.length, where).toBeGreaterThan(0);
        for (const video of videos) {
          // Turned down for a URL that isn't one video on YouTube or
          // Bilibili, an empty or long title, a bad start, or a thumbnail
          // that isn't Bilibili's.
          expect(catalogVideo(video), `${where}: ${video.url}`).not.toBeNull();
        }
        const ids = videos.map((video) => {
          const { site, id } = parseVideoUrl(video.url)!;
          return `${site}:${id}`;
        });
        expect(new Set(ids).size, where).toBe(ids.length);
      }
    }
  });

  it("gives Bilibili videos a cover, since it can't be worked out", () => {
    for (const source of CATALOG_SOURCES) {
      for (const [folder, videos] of Object.entries(source.itemVideos ?? {})) {
        for (const video of videos) {
          if (parseVideoUrl(video.url)?.site === "bilibili")
            expect(video.thumbnail, `${source.key}/${folder}`).toBeDefined();
        }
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
