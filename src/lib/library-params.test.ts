import { describe, expect, it } from "vitest";

import {
  filterQuery,
  hasFilters,
  keepKnownFilters,
  type LibraryFilters,
  libraryHref,
  MAX_TAG_FILTERS,
  NO_FILTERS,
  parseLibraryFilters,
  parseLibraryParams,
  parseLibrarySearch,
} from "./library-params";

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

describe("parseLibraryFilters", () => {
  it("has no filters by default", () => {
    expect(parseLibraryFilters({})).toEqual(NO_FILTERS);
    expect(hasFilters(parseLibraryFilters({}))).toBe(false);
  });

  it("reads a folder, a category, tags, how to match them and favorites", () => {
    const filters = parseLibraryFilters({
      folder: "f1",
      category: "c1",
      tag: ["t1", "t2"],
      match: "all",
      favorites: "1",
    });
    expect(filters).toEqual({
      folder: "f1",
      category: "c1",
      tags: ["t1", "t2"],
      match: "all",
      favorites: true,
    });
    expect(hasFilters(filters)).toBe(true);
  });

  it("reads none as prompts in no folder or category", () => {
    expect(parseLibraryFilters({ folder: "none", category: "none" })).toEqual({
      ...NO_FILTERS,
      folder: null,
      category: null,
    });
  });

  it("ignores blank and repeated values and anything unexpected", () => {
    expect(
      parseLibraryFilters({
        folder: " ",
        category: ["c1", "c2"],
        tag: ["t1", " t1 ", "", "t2"],
        match: "most",
        favorites: "yes",
      }),
    ).toEqual({ ...NO_FILTERS, category: "c1", tags: ["t1", "t2"] });
  });

  it("keeps at most the first tags", () => {
    const tag = Array.from({ length: MAX_TAG_FILTERS + 5 }, (_, i) => `t${i}`);
    expect(parseLibraryFilters({ tag }).tags).toEqual(
      tag.slice(0, MAX_TAG_FILTERS),
    );
  });

  it("counts a filter on no folder or no category", () => {
    expect(hasFilters({ ...NO_FILTERS, folder: null })).toBe(true);
    expect(hasFilters({ ...NO_FILTERS, category: null })).toBe(true);
    // Matching all tags means nothing without any.
    expect(hasFilters({ ...NO_FILTERS, match: "all" })).toBe(false);
    expect(hasFilters(undefined)).toBe(false);
  });
});

describe("keepKnownFilters", () => {
  const known = { folderIds: ["f1"], categoryIds: ["c1"], tagIds: ["t1"] };

  it("keeps the user's folders, categories and tags, and none", () => {
    const filters: LibraryFilters = {
      folder: "f1",
      category: null,
      tags: ["t1"],
      match: "all",
      favorites: true,
    };
    expect(keepKnownFilters(filters, known)).toEqual(filters);
  });

  it("drops ones the user doesn't have", () => {
    expect(
      keepKnownFilters(
        {
          ...NO_FILTERS,
          folder: "gone",
          category: "theirs",
          tags: ["t1", "x"],
        },
        known,
      ),
    ).toEqual({ ...NO_FILTERS, tags: ["t1"] });
  });
});

describe("filterQuery", () => {
  it("asks for nothing without filters", () => {
    expect(filterQuery(NO_FILTERS)).toEqual({});
  });

  it("turns each filter into the list query", () => {
    expect(
      filterQuery({
        folder: null,
        category: "c1",
        tags: ["t1", "t2"],
        match: "all",
        favorites: true,
      }),
    ).toEqual({
      folderId: null,
      categoryId: "c1",
      tagIds: ["t1", "t2"],
      tagMatch: "all",
      favoritesOnly: true,
    });
  });

  it("asks for the folder and its subfolders when they're included", () => {
    expect(filterQuery({ ...NO_FILTERS, folder: "f1" })).toEqual({
      folderId: "f1",
    });
    expect(filterQuery({ ...NO_FILTERS, folder: "f1" }, ["f1", "f2"])).toEqual({
      folderIds: ["f1", "f2"],
    });
  });
});

describe("libraryHref with filters", () => {
  const base = { view: "grid", page: 1, subfolders: false } as const;

  it("puts every filter in the URL, before the view and page", () => {
    expect(
      libraryHref({
        view: "list",
        page: 2,
        subfolders: true,
        filters: {
          folder: "f1",
          category: null,
          tags: ["t1", "t2"],
          match: "all",
          favorites: true,
        },
      }),
    ).toBe(
      "/?folder=f1&subfolders=1&category=none&tag=t1&tag=t2&match=all&favorites=1&view=list&page=2",
    );
  });

  it("leaves out matching all tags when there are none, and empty filters", () => {
    expect(
      libraryHref({ ...base, filters: { ...NO_FILTERS, match: "all" } }),
    ).toBe("/");
    expect(
      libraryHref({ ...base, filters: { ...NO_FILTERS, tags: ["t1"] } }),
    ).toBe("/?tag=t1");
  });

  it("reads back what it writes", () => {
    const filters: LibraryFilters = {
      folder: null,
      category: "c 1",
      tags: ["t&1", "t2"],
      match: "all",
      favorites: false,
    };
    const url = new URL(libraryHref({ ...base, filters }), "http://x");
    const searchParams = Object.fromEntries(
      [...new Set(url.searchParams.keys())].map((key) => {
        const values = url.searchParams.getAll(key);
        return [key, values.length > 1 ? values : values[0]];
      }),
    );
    expect(parseLibraryFilters(searchParams)).toEqual(filters);
  });
});

describe("the library's search", () => {
  it("reads ?q=, tidied up", () => {
    expect(parseLibrarySearch({ q: "  follow-up   email " })).toBe(
      "follow-up email",
    );
    expect(parseLibrarySearch({ q: ["first", "second"] })).toBe("first");
    expect(parseLibrarySearch({ q: "   " })).toBeUndefined();
    expect(parseLibrarySearch({})).toBeUndefined();
  });

  it("goes first in links, and keeps the filters, view and page", () => {
    expect(
      libraryHref({
        view: "list",
        page: 2,
        subfolders: false,
        filters: { ...NO_FILTERS, favorites: true },
        search: "follow-up email",
      }),
    ).toBe("/?q=follow-up+email&favorites=1&view=list&page=2");
  });

  it("is read back as it was written", () => {
    const href = libraryHref({
      view: "grid",
      page: 1,
      subfolders: false,
      search: "a&b = c?",
    });
    const query = Object.fromEntries(new URL(href, "http://x").searchParams);
    expect(parseLibrarySearch(query)).toBe("a&b = c?");
  });
});

describe("the sort", () => {
  it("reads ?sort=, leaving out one that doesn't exist", () => {
    expect(parseLibraryParams({ sort: "most-used" }).sort).toBe("most-used");
    expect(parseLibraryParams({ sort: ["title", "created"] }).sort).toBe(
      "title",
    );
    expect(parseLibraryParams({ sort: "oldest" })).not.toHaveProperty("sort");
    expect(parseLibraryParams({})).not.toHaveProperty("sort");
  });

  it("goes in links whenever there's one, even the default", () => {
    expect(
      libraryHref({
        sort: "updated",
        view: "grid",
        page: 1,
        subfolders: false,
      }),
    ).toBe("/?sort=updated");
    expect(
      libraryHref({
        sort: "recently-used",
        view: "list",
        page: 2,
        subfolders: false,
        filters: { ...NO_FILTERS, favorites: true },
        search: "email",
      }),
    ).toBe("/?q=email&favorites=1&sort=recently-used&view=list&page=2");
  });

  it("is read back as it was written", () => {
    const href = libraryHref(
      { sort: "most-used", view: "list", page: 1, subfolders: true },
      "/folders/f1",
    );
    const query = Object.fromEntries(new URL(href, "http://x").searchParams);
    expect(parseLibraryParams(query)).toEqual({
      sort: "most-used",
      view: "list",
      page: 1,
      subfolders: true,
    });
  });
});
