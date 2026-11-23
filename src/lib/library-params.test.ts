import { describe, expect, it } from "vitest";

import { libraryHref, parseLibraryParams } from "./library-params";

describe("parseLibraryParams", () => {
  it("defaults to the grid and page 1", () => {
    expect(parseLibraryParams({})).toEqual({
      view: "grid",
      page: 1,
      subfolders: false,
    });
  });

  it("reads the list view and a page number", () => {
    expect(parseLibraryParams({ view: "list", page: "3" })).toEqual({
      view: "list",
      page: 3,
      subfolders: false,
    });
  });

  it.each([{ view: "table" }, { page: "0" }, { page: "-2" }, { page: "abc" }])(
    "falls back to defaults for %o",
    (params) => {
      expect(parseLibraryParams(params)).toEqual({
        view: "grid",
        page: 1,
        subfolders: false,
      });
    },
  );

  it("uses the first value when a parameter repeats", () => {
    expect(
      parseLibraryParams({ view: ["list", "grid"], page: ["2", "5"] }),
    ).toEqual({
      view: "list",
      page: 2,
      subfolders: false,
    });
  });
});

describe("libraryHref", () => {
  it("leaves out defaults", () => {
    expect(libraryHref({ view: "grid", page: 1, subfolders: false })).toBe("/");
  });

  it("keeps the view and page", () => {
    expect(libraryHref({ view: "list", page: 1, subfolders: false })).toBe(
      "/?view=list",
    );
    expect(libraryHref({ view: "grid", page: 2, subfolders: false })).toBe(
      "/?page=2",
    );
    expect(libraryHref({ view: "list", page: 3, subfolders: false })).toBe(
      "/?view=list&page=3",
    );
  });

  it("uses another page's path, such as a folder's", () => {
    expect(
      libraryHref({ view: "grid", page: 1, subfolders: false }, "/folders/f1"),
    ).toBe("/folders/f1");
    expect(
      libraryHref({ view: "list", page: 2, subfolders: false }, "/folders/f1"),
    ).toBe("/folders/f1?view=list&page=2");
  });

  it("keeps prompts from subfolders, first", () => {
    expect(
      libraryHref({ view: "list", page: 2, subfolders: true }, "/folders/f1"),
    ).toBe("/folders/f1?subfolders=1&view=list&page=2");
  });
});

describe("parseLibraryParams subfolders", () => {
  it("only includes subfolders for ?subfolders=1", () => {
    expect(parseLibraryParams({ subfolders: "1" }).subfolders).toBe(true);
    expect(parseLibraryParams({ subfolders: "yes" }).subfolders).toBe(false);
    expect(parseLibraryParams({}).subfolders).toBe(false);
  });
});
