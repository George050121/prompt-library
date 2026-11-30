import { describe, expect, it } from "vitest";

import type { ExportedPrompt } from "./format";
import {
  promptFromMarkdown,
  promptToMarkdown,
  splitAtHeadings,
  splitFrontMatter,
  titleFromFileName,
  titleFromText,
} from "./markdown";

const prompt: ExportedPrompt = {
  title: 'Say "hi" to {{name}}',
  body: "\nLine one\n---\nLine three\n",
  description: "Greets: someone\nnicely",
  folder: ["Work"],
  category: "Writing",
  tags: ["email", "quick-win"],
  isFavorite: true,
  createdAt: "2026-01-02T03:04:05.000Z",
  updatedAt: "2026-02-03T04:05:06.000Z",
};

describe("promptToMarkdown and promptFromMarkdown", () => {
  it("round-trip a prompt's text and details", () => {
    const markdown = promptToMarkdown(prompt);
    expect(markdown).toMatch(/^---\ntitle: "Say \\"hi\\" to \{\{name\}\}"\n/);
    expect(promptFromMarkdown(markdown, "fallback")).toEqual({
      title: prompt.title,
      body: prompt.body,
      description: prompt.description,
      category: "Writing",
      tags: ["email", "quick-win"],
      isFavorite: true,
      createdAt: prompt.createdAt,
      updatedAt: prompt.updatedAt,
    });
  });

  it("leaves out empty details", () => {
    const markdown = promptToMarkdown({
      ...prompt,
      description: null,
      category: null,
      tags: [],
      isFavorite: false,
    });
    expect(markdown).not.toMatch(/description|category|tags|favorite/);
    const read = promptFromMarkdown(markdown, "fallback");
    expect(read.category).toBeUndefined();
    expect(read.tags).toBeUndefined();
    expect(read.isFavorite).toBeUndefined();
  });

  it("reads Markdown without front matter as the text, with the fallback title", () => {
    expect(promptFromMarkdown("# Role\nYou help.", "my-prompt")).toEqual({
      title: "my-prompt",
      body: "# Role\nYou help.",
    });
  });
});

describe("splitFrontMatter", () => {
  it("reads the usual YAML forms", () => {
    const front = splitFrontMatter(
      [
        "---",
        "title: Plain title",
        "Description: 'It''s quoted'",
        "tags:",
        "  - one",
        '  - "two"',
        "category: [not, a list]",
        "favorite: yes",
        "unknown: ignored",
        "---",
        "Body",
      ].join("\n"),
    );
    expect(front?.body).toBe("Body");
    expect(Object.fromEntries(front!.fields)).toEqual({
      title: "Plain title",
      description: "It's quoted",
      tags: ["one", "two"],
      category: ["not", "a list"],
      favorite: true,
      unknown: "ignored",
    });
  });

  it("takes empty front matter", () => {
    expect(splitFrontMatter("---\n---\nBody")).toEqual({
      fields: new Map(),
      body: "Body",
    });
  });

  it("is null without front matter", () => {
    expect(splitFrontMatter("Body\n---\n")).toBeNull();
    expect(splitFrontMatter("--- not front matter")).toBeNull();
  });

  it("takes tags as one line", () => {
    const read = promptFromMarkdown("---\ntags: one, two three\n---\nx", "t");
    expect(read.tags).toEqual(["one", "two", "three"]);
  });
});

describe("splitAtHeadings", () => {
  it("makes a prompt of each top-level heading", () => {
    expect(
      splitAtHeadings(
        [
          "# First",
          "",
          "One",
          "## Not a split",
          "",
          "# Second #",
          "Two",
          "",
        ].join("\n"),
      ),
    ).toEqual([
      { title: "First", body: "One\n## Not a split" },
      { title: "Second", body: "Two" },
    ]);
  });

  it("ignores headings in code blocks, and keeps text before the first", () => {
    expect(
      splitAtHeadings(
        ["Intro line", "", "# C#", "```sh", "# a comment", "```", "Done"].join(
          "\n",
        ),
      ),
    ).toEqual([
      { title: "Intro line", body: "Intro line" },
      { title: "C#", body: "```sh\n# a comment\n```\nDone" },
    ]);
  });

  it("finds nothing in blank text", () => {
    expect(splitAtHeadings("\n  \n")).toEqual([]);
  });
});

describe("titles", () => {
  it("come from the first line, without a heading's #", () => {
    expect(titleFromText("\n\n## Review this code\nMore")).toBe(
      "Review this code",
    );
    expect(titleFromText("x".repeat(100))).toHaveLength(80);
  });

  it("come from file names, without the extension", () => {
    expect(titleFromFileName("Code review.md")).toBe("Code review");
    expect(titleFromFileName(".md")).toBe(".md");
  });
});
