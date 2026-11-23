import { describe, expect, it } from "vitest";

import { safeCallbackURL } from "./redirects";

describe("safeCallbackURL", () => {
  it("keeps paths on this site", () => {
    expect(safeCallbackURL("/favorites")).toBe("/favorites");
    expect(safeCallbackURL("/prompts/123?tab=versions")).toBe(
      "/prompts/123?tab=versions",
    );
  });

  it("uses the first value when the parameter appears more than once", () => {
    expect(safeCallbackURL(["/favorites", "/other"])).toBe("/favorites");
  });

  it("falls back to the home page when nothing is given", () => {
    expect(safeCallbackURL(undefined)).toBe("/");
    expect(safeCallbackURL("")).toBe("/");
    expect(safeCallbackURL([])).toBe("/");
  });

  it.each([
    "https://evil.example",
    "http://evil.example/favorites",
    "//evil.example",
    "/\\evil.example",
    "javascript:alert(1)",
    "favorites",
  ])("rejects %s, which isn't a path on this site", (value) => {
    expect(safeCallbackURL(value)).toBe("/");
  });
});
