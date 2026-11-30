import { describe, expect, it } from "vitest";

import { EXPORT_FORMAT, IMPORT_LIMITS } from "./format";
import { parseImportFiles, parsePastedText } from "./parse";

const file = (contents: object) =>
  JSON.stringify({ format: EXPORT_FORMAT, version: 1, ...contents });

describe("parseImportFiles", () => {
  it("reads a library export", () => {
    const { bundle, problems, error } = parseImportFiles([
      {
        name: "library.json",
        text: file({
          folders: [["Work"], ["Work", "Emails"]],
          categories: [{ name: "Writing", color: "blue" }],
          tags: ["email"],
          prompts: [
            {
              title: " Follow up ",
              body: "Hi {{name}}",
              description: "",
              folder: ["Work", "Emails"],
              category: "Writing",
              tags: ["#Email", "email"],
              isFavorite: true,
              createdAt: "2026-01-01T00:00:00.000Z",
              updatedAt: "not a date",
            },
          ],
        }),
      },
    ]);
    expect(problems).toEqual([]);
    expect(error).toBeNull();
    expect(bundle).toEqual({
      folders: [["Work"], ["Work", "Emails"]],
      categories: [{ name: "Writing", color: "blue" }],
      tags: ["email"],
      prompts: [
        {
          title: "Follow up",
          body: "Hi {{name}}",
          description: null,
          folder: ["Work", "Emails"],
          category: "Writing",
          tags: ["email"],
          isFavorite: true,
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: undefined,
        },
      ],
    });
  });

  it("lists what can't be imported and keeps the rest", () => {
    const { bundle, problems } = parseImportFiles([
      {
        name: "library.json",
        text: file({
          folders: [Array(11).fill("Deep")],
          categories: [{ name: "Odd color", color: "plaid" }],
          prompts: [
            { title: "Fine", body: "Text" },
            { title: "Empty", body: "   " },
            { body: "No title" },
          ],
        }),
      },
      { name: "broken.json", text: "{" },
      { name: "other.json", text: '{"hello": true}' },
      { name: "picture.png", text: "" },
    ]);
    expect(bundle.prompts.map((prompt) => prompt.title)).toEqual(["Fine"]);
    // A color the app doesn't have is dropped, not a problem.
    expect(bundle.categories).toEqual([{ name: "Odd color" }]);
    expect(problems).toEqual([
      "Folder “Deep / Deep / Deep / Deep / Deep / Deep / Deep / Deep / Dee…”: Folders can only nest 10 levels deep.",
      "“Empty”: The prompt can't be empty.",
      "Prompt 3 in library.json: A prompt needs a title and text.",
      "broken.json isn’t valid JSON.",
      "other.json isn’t a Prompt Library export.",
      "picture.png: Choose a .json, .md or .txt file.",
    ]);
  });

  it("refuses files from a newer version", () => {
    const { problems } = parseImportFiles([
      { name: "new.json", text: file({ version: 2, prompts: [] }) },
    ]);
    expect(problems).toEqual([
      "new.json is from a newer version of Prompt Library, so it can’t be imported here.",
    ]);
  });

  it("reads each Markdown or text file as a prompt", () => {
    const { bundle } = parseImportFiles([
      {
        name: "Code review.md",
        text: "---\r\ntitle: Review\r\ntags: [code]\r\n---\r\n\r\nCheck {{diff}}\r\n",
      },
      { name: "notes.txt", text: "\uFEFFJust text" },
    ]);
    expect(bundle.tags).toEqual([]);
    expect(bundle.prompts).toEqual([
      expect.objectContaining({
        title: "Review",
        body: "Check {{diff}}\n",
        tags: ["code"],
      }),
      expect.objectContaining({ title: "notes", body: "Just text" }),
    ]);
  });

  it("counts a category or tag from two files once", () => {
    const { bundle } = parseImportFiles([
      {
        name: "a.json",
        text: file({
          categories: [{ name: "Code" }],
          tags: ["x"],
          prompts: [],
        }),
      },
      {
        name: "b.json",
        text: file({
          categories: [{ name: "code", color: "red" }],
          tags: ["x"],
          prompts: [],
        }),
      },
    ]);
    expect(bundle.categories).toEqual([{ name: "Code" }]);
    expect(bundle.tags).toEqual(["x"]);
  });

  it("can't import more than the limit", () => {
    const prompts = Array.from({ length: IMPORT_LIMITS.prompts + 1 }, () => ({
      title: "T",
      body: "B",
    }));
    const { error } = parseImportFiles([
      { name: "big.json", text: file({ prompts }) },
    ]);
    expect(error).toBe("Import up to 2,000 prompts at a time.");
  });
});

describe("parsePastedText", () => {
  it("makes one prompt titled from its first line", () => {
    const { bundle } = parsePastedText(
      "\n\nSummarize this article\n{{article}}\n\n",
      "none",
    );
    expect(bundle.prompts).toEqual([
      expect.objectContaining({
        title: "Summarize this article",
        body: "Summarize this article\n{{article}}",
      }),
    ]);
    // Details the text doesn't give stay unknown.
    expect(bundle.prompts[0]!.category).toBeUndefined();
  });

  it("makes a prompt for each heading", () => {
    const { bundle, problems } = parsePastedText(
      "# One\nFirst\n# Two\n\n# Three\nThird",
      "headings",
    );
    expect(bundle.prompts.map(({ title, body }) => [title, body])).toEqual([
      ["One", "First"],
      ["Three", "Third"],
    ]);
    expect(problems).toEqual(["“Two”: The prompt can't be empty."]);
  });

  it("reads a pasted export", () => {
    const { bundle } = parsePastedText(
      file({ prompts: [{ title: "T", body: "B" }] }),
      "headings",
    );
    expect(bundle.prompts).toHaveLength(1);
  });

  it("finds nothing in blank text", () => {
    expect(parsePastedText("  \n", "none").bundle.prompts).toEqual([]);
  });
});
