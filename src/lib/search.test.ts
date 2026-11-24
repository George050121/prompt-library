import { describe, expect, it } from "vitest";

import {
  highlightParts,
  MAX_SEARCH_LENGTH,
  MAX_SEARCH_WORDS,
  matchSnippet,
  normalizeSearch,
  resultPreview,
  searchWords,
} from "./search";

describe("normalizeSearch", () => {
  it("trims, collapses spaces and cuts to the limit", () => {
    expect(normalizeSearch("  follow-up \n  email ")).toBe("follow-up email");
    expect(normalizeSearch("x".repeat(MAX_SEARCH_LENGTH + 5))).toHaveLength(
      MAX_SEARCH_LENGTH,
    );
    expect(normalizeSearch(`${"x".repeat(MAX_SEARCH_LENGTH - 1)} y`)).toBe(
      "x".repeat(MAX_SEARCH_LENGTH - 1),
    );
  });

  it("is undefined for nothing", () => {
    expect(normalizeSearch(undefined)).toBeUndefined();
    expect(normalizeSearch("")).toBeUndefined();
    expect(normalizeSearch("   ")).toBeUndefined();
  });
});

describe("searchWords", () => {
  it("splits on anything but letters and digits, lowercased, each once", () => {
    expect(searchWords("Follow-up E-mail, follow UP v2!")).toEqual([
      "follow",
      "up",
      "e",
      "mail",
      "v2",
    ]);
    expect(searchWords("café 東京")).toEqual(["café", "東京"]);
  });

  it("has no words for punctuation, and keeps the first few", () => {
    expect(searchWords("?! -- ...")).toEqual([]);
    const many = Array.from({ length: 15 }, (_, index) => `w${index}`);
    expect(searchWords(many.join(" "))).toEqual(
      many.slice(0, MAX_SEARCH_WORDS),
    );
  });
});

describe("highlightParts", () => {
  const matches = new Set(["email", "follow"]);

  it("marks the matching words, ignoring case", () => {
    expect(highlightParts("Follow-up EMAIL to {{name}}.", matches)).toEqual([
      { text: "Follow", match: true },
      { text: "-up ", match: false },
      { text: "EMAIL", match: true },
      { text: " to {{name}}.", match: false },
    ]);
  });

  it("matches whole words only", () => {
    expect(highlightParts("emails", matches)).toEqual([
      { text: "emails", match: false },
    ]);
  });

  it("leaves the text whole with nothing to mark", () => {
    expect(highlightParts("Hello", new Set())).toEqual([
      { text: "Hello", match: false },
    ]);
    expect(highlightParts("", matches)).toEqual([]);
  });
});

describe("matchSnippet", () => {
  const matches = new Set(["invoice"]);

  it("starts at the beginning when the match is near it", () => {
    expect(matchSnippet("Send the invoice today.", matches)).toBe(
      "Send the invoice today.",
    );
  });

  it("starts a word or so before a later match, after an ellipsis", () => {
    const text = `${"Lots of setup first. ".repeat(10)}Then send the invoice.`;
    expect(matchSnippet(text, matches, { context: 22 })).toBe(
      "…first. Then send the invoice.",
    );
  });

  it("cuts long text after the match", () => {
    const text = `Invoice ${"words ".repeat(100)}`;
    const snippet = matchSnippet(text, matches, { maxLength: 40 });
    expect(snippet?.startsWith("Invoice words")).toBe(true);
    expect(snippet?.endsWith("…")).toBe(true);
  });

  it("is undefined when nothing matches", () => {
    expect(matchSnippet("Nothing here", matches)).toBeUndefined();
  });
});

describe("resultPreview", () => {
  const matches = new Set(["invoice"]);

  it("prefers the body, then the description", () => {
    expect(
      resultPreview(
        { body: "Send the invoice.", description: "An invoice reminder" },
        matches,
      ),
    ).toBe("Send the invoice.");
    expect(
      resultPreview(
        { body: "Send it.", description: "An invoice reminder" },
        matches,
      ),
    ).toBe("An invoice reminder");
    expect(
      resultPreview({ body: "Send it.", description: null }, matches),
    ).toBeUndefined();
  });
});
