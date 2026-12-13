import { describe, expect, it } from "vitest";

import { catalogAuthor, githubAvatarUrl, repoUrl } from "./attribution";

describe("githubAvatarUrl", () => {
  it("is the picture of a GitHub account", () => {
    expect(githubAvatarUrl("https://github.com/mattpocock")).toBe(
      "https://avatars.githubusercontent.com/mattpocock?s=96",
    );
    expect(githubAvatarUrl("https://github.com/anthropics/")).toBe(
      "https://avatars.githubusercontent.com/anthropics?s=96",
    );
  });

  it("is null for anything that isn't a GitHub account's page", () => {
    expect(githubAvatarUrl("https://example.com/mattpocock")).toBeNull();
    expect(githubAvatarUrl("http://github.com/mattpocock")).toBeNull();
    expect(githubAvatarUrl("https://github.com/mattpocock/skills")).toBeNull();
    expect(githubAvatarUrl("https://github.com/")).toBeNull();
    expect(githubAvatarUrl("https://github.com/-bad-")).toBeNull();
    expect(githubAvatarUrl("not a url")).toBeNull();
  });
});

describe("catalogAuthor", () => {
  it("is the author the catalog file names for the source", () => {
    expect(catalogAuthor("mattpocock-skills", "mattpocock/skills")).toEqual({
      name: "Matt Pocock",
      url: "https://github.com/mattpocock",
      avatarUrl: "https://avatars.githubusercontent.com/mattpocock?s=96",
    });
    expect(catalogAuthor("anthropic-skills", "anthropics/skills").name).toBe(
      "Anthropic",
    );
  });

  it("is the repo's owner for a source the file no longer lists", () => {
    expect(catalogAuthor("gone-skills", "someone/skills")).toEqual({
      name: "someone",
      url: "https://github.com/someone",
      avatarUrl: "https://avatars.githubusercontent.com/someone?s=96",
    });
  });
});

describe("repoUrl", () => {
  it("is the repo's page on GitHub", () => {
    expect(repoUrl("mattpocock/skills")).toBe(
      "https://github.com/mattpocock/skills",
    );
  });
});
