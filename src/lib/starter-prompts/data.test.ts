import { describe, expect, it } from "vitest";

import { DEFAULT_CATEGORIES } from "@/lib/categories/defaults";
import { folderPathKey } from "@/lib/import-export/format";
import { parseTemplate } from "@/lib/prompts/variables";

import {
  STARTER_FOLDER,
  STARTER_PROMPT_COUNT,
  starterBundle,
  starterBundleAt,
} from "./data";

const { folders, categories, tags, prompts } = starterBundle;

describe("starter prompts", () => {
  it("has two dozen prompts in six topic folders", () => {
    expect(STARTER_PROMPT_COUNT).toBe(24);
    expect(folders).toEqual([
      [STARTER_FOLDER],
      [STARTER_FOLDER, "Writing"],
      [STARTER_FOLDER, "Work"],
      [STARTER_FOLDER, "Coding"],
      [STARTER_FOLDER, "Learning"],
      [STARTER_FOLDER, "Planning"],
      [STARTER_FOLDER, "Career"],
    ]);
  });

  it("puts every prompt in one of its folders, none at the top", () => {
    const subfolders = new Set(folders.slice(1).map(folderPathKey));
    for (const prompt of prompts) {
      expect(subfolders, prompt.title).toContain(folderPathKey(prompt.folder));
    }
    // Every folder has prompts in it.
    expect(new Set(prompts.map((p) => folderPathKey(p.folder)))).toEqual(
      subfolders,
    );
  });

  it("gives each prompt a title of its own and a description", () => {
    const titles = prompts.map((prompt) => prompt.title);
    expect(new Set(titles).size).toBe(titles.length);
    for (const prompt of prompts) {
      expect(prompt.description, prompt.title).toBeTruthy();
    }
  });

  it("only uses the default categories, with their colors", () => {
    for (const prompt of prompts) {
      expect(
        DEFAULT_CATEGORIES.map((category) => category.name),
        prompt.title,
      ).toContain(prompt.category);
    }
    for (const category of categories) {
      expect(DEFAULT_CATEGORIES).toContainEqual(category);
    }
    expect(categories.map((category) => category.name).sort()).toEqual(
      [...new Set(prompts.map((prompt) => prompt.category))].sort(),
    );
  });

  it("lists every tag the prompts use, as tidy tag names", () => {
    const used = new Set(prompts.flatMap((prompt) => prompt.tags ?? []));
    expect(new Set(tags)).toEqual(used);
    for (const tag of tags) expect(tag).toMatch(/^[a-z]+(-[a-z]+)*$/);
  });

  it("gives every prompt variables, all written so the app finds them", () => {
    for (const prompt of prompts) {
      const variables = parseTemplate(prompt.body).filter(
        (part) => part.kind === "variable",
      );
      expect(variables.length, prompt.title).toBeGreaterThan(0);
      // Anything in double braces the app wouldn't treat as a variable would
      // be left in the prompt as plain text.
      const braces = prompt.body.match(/\{\{[^{}\n]*\}\}/g) ?? [];
      expect(
        variables.map((part) => part.text),
        prompt.title,
      ).toEqual(braces);
    }
  });

  it("dates each prompt a millisecond before the one above it", () => {
    const now = new Date("2026-12-02T12:00:00.000Z");
    const dated = starterBundleAt(now).prompts;
    expect(dated.map((prompt) => prompt.title)).toEqual(
      prompts.map((prompt) => prompt.title),
    );
    expect(dated[0]?.updatedAt).toBe("2026-12-02T12:00:00.000Z");
    expect(dated[1]?.updatedAt).toBe("2026-12-02T11:59:59.999Z");
    expect(dated.at(-1)?.createdAt).toBe("2026-12-02T11:59:59.977Z");
    // The shared bundle itself has no dates.
    expect(prompts[0]?.updatedAt).toBeUndefined();
  });

  it("keeps the prompts short enough to read at a glance", () => {
    for (const prompt of prompts) {
      expect(prompt.body.length, prompt.title).toBeLessThan(1_000);
    }
  });
});
