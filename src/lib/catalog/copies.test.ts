import { describe, expect, it } from "vitest";

import { PROMPT_LIMITS } from "@/lib/prompts/schemas";

import {
  type CopyableItem,
  creditLines,
  libraryCopy,
  libraryCopyNote,
  skillExportFiles,
  skillName,
} from "./copies";

const SKILL = [
  "---",
  "name: grill-me",
  "description: Interview me about a plan.",
  "---",
  "",
  "Ask me one question at a time about {{plan}}.",
  "",
].join("\n");

const item: CopyableItem = {
  name: "grill-me",
  description: "Interview me about a plan.",
  content: SKILL,
  license: "MIT",
  url: "https://github.com/mattpocock/skills/tree/main/skills/productivity/grill-me",
  licenseUrl: "https://github.com/mattpocock/skills/blob/main/LICENSE",
  repo: "mattpocock/skills",
  author: { name: "Matt Pocock", url: "https://github.com/mattpocock" },
};

describe("creditLines", () => {
  it("says where it's from and its license", () => {
    expect(creditLines(item)).toEqual([
      "From mattpocock/skills by Matt Pocock: https://github.com/mattpocock/skills/tree/main/skills/productivity/grill-me",
      "License: MIT, https://github.com/mattpocock/skills/blob/main/LICENSE",
    ]);
  });

  it("leaves out what isn't known", () => {
    expect(creditLines({ ...item, licenseUrl: null })[1]).toBe("License: MIT");
    expect(
      creditLines({ ...item, license: null, licenseUrl: null }),
    ).toHaveLength(1);
  });
});

describe("libraryCopy", () => {
  it("takes the name, the instructions and the description with the credit", () => {
    expect(libraryCopy(item)).toEqual({
      title: "grill-me",
      body: "Ask me one question at a time about {{plan}}.",
      description: [
        "Interview me about a plan.",
        "",
        ...creditLines(item),
      ].join("\n"),
    });
  });

  it("keeps the credit when there's no description", () => {
    expect(libraryCopy({ ...item, description: "" }).description).toBe(
      creditLines(item).join("\n"),
    );
  });

  it("shortens a long description to fit, never the credit", () => {
    const { description } = libraryCopy({
      ...item,
      description: "Plan it. ".repeat(200),
    });
    expect(description.length).toBeLessThanOrEqual(PROMPT_LIMITS.description);
    expect(description).toMatch(/…\n\nFrom mattpocock\/skills by Matt Pocock/);
    expect(description.endsWith(creditLines(item).join("\n"))).toBe(true);
  });

  it("copies a skill that's all front matter whole", () => {
    const content = "---\nname: empty\n---\n";
    expect(libraryCopy({ ...item, content }).body).toBe(content);
  });

  it("keeps a skill with no front matter as it is", () => {
    expect(libraryCopy({ ...item, content: "Just do it." }).body).toBe(
      "Just do it.",
    );
  });
});

describe("libraryCopyNote", () => {
  it("says which repo it came from", () => {
    expect(libraryCopyNote("mattpocock/skills")).toBe(
      "Copied from mattpocock/skills on Discover",
    );
  });
});

describe("skillExportFiles", () => {
  it("is the SKILL.md as published, with a note of where it's from", () => {
    const files = skillExportFiles(item, new Date("2026-12-13T10:00:00Z"));
    expect(files.map((file) => file.path)).toEqual([
      ".claude/skills/",
      ".claude/skills/grill-me/SKILL.md",
      ".claude/skills/grill-me/SOURCE.md",
    ]);
    expect(files[1]!.data).toBe(SKILL);
    expect(files[2]!.data).toBe(
      [
        "# grill-me",
        "",
        "Interview me about a plan.",
        "",
        "- Author: Matt Pocock, https://github.com/mattpocock",
        "- Source: https://github.com/mattpocock/skills/tree/main/skills/productivity/grill-me",
        "- License: MIT, https://github.com/mattpocock/skills/blob/main/LICENSE",
        "",
        "Exported from Discover in Prompt Library on 2026-12-13.",
        "SKILL.md is exactly as published. If it uses other files, such as",
        "scripts, get them from the source.",
        "",
      ].join("\n"),
    );
  });

  it("names the folder as a Claude Code command", () => {
    expect(skillName({ name: "Doc Co-authoring" })).toBe("doc-co-authoring");
    const [, skill] = skillExportFiles(
      { ...item, name: "Doc Co-authoring" },
      new Date(),
    );
    expect(skill!.path).toBe(".claude/skills/doc-co-authoring/SKILL.md");
  });
});
