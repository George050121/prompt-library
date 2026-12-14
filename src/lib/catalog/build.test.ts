import { describe, expect, it } from "vitest";

import { skillFile } from "@/test/fake-github";

import { buildItems, unapprovedLicenseFiles } from "./build";
import type { LicenseFile, RepoSnapshot, SkillSnapshot } from "./github";
import { type CatalogSourceConfig, LINK_ONLY, NOTICE } from "./sources";

const MIT = "a".repeat(40);
const APACHE = "b".repeat(40);
const NOTICES = "c".repeat(40);
const CC_BY_NC = "d".repeat(40);
const UNREVIEWED = "e".repeat(40);
const CREDITS = "f".repeat(40);

const source: CatalogSourceConfig = {
  key: "test-skills",
  repo: "someone/skills",
  folders: ["skills"],
  author: { name: "Someone", url: "https://github.com/someone" },
  tags: ["coding"],
  itemTags: { tdd: ["testing", "coding"] },
  itemVideos: {
    tdd: [
      {
        title: "TDD with an agent",
        url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1m30s",
      },
      // A typo the catalog's tests would catch: left out.
      { title: "Broken", url: "https://www.youtube.com/watch?v=nope" },
      {
        title: "TDD 教程",
        url: "https://www.bilibili.com/video/BV1GJ411x7h7",
        thumbnail: "https://i0.hdslb.com/bfs/archive/cover.jpg",
      },
    ],
  },
  licenses: {
    [MIT]: "MIT",
    [APACHE]: "Apache-2.0",
    [NOTICES]: NOTICE,
    [CC_BY_NC]: "CC-BY-NC-4.0",
    [CREDITS]: LINK_ONLY,
  },
};

function file(
  path: string,
  sha: string,
  symlink = false,
  folder = path.split("/").slice(0, -1).join("/"),
): LicenseFile {
  return { path, folder, sha, symlink };
}

const rootMit = file("LICENSE", MIT);

function snapshot(skills: Partial<SkillSnapshot>[]): RepoSnapshot {
  return {
    repo: "someone/skills",
    stars: 10,
    license: "MIT",
    branch: "main",
    pushedAt: null,
    skills: skills.map((skill) => ({
      path: `skills/${skill.folder ?? "tdd"}`,
      folder: "tdd",
      skillFile: skillFile("tdd", "Test first."),
      licenseFiles: [rootMit],
      ...skill,
    })),
  };
}

const build = (skills: Partial<SkillSnapshot>[]) =>
  buildItems(source, snapshot(skills));

describe("buildItems", () => {
  it("copies a skill under an approved open license, with links and tags", () => {
    const [item] = build([{}]);

    expect(item).toEqual({
      path: "skills/tdd",
      name: "tdd",
      description: "Test first.",
      content: skillFile("tdd", "Test first."),
      license: "MIT",
      url: "https://github.com/someone/skills/tree/main/skills/tdd",
      licenseUrl: "https://github.com/someone/skills/blob/main/LICENSE",
      tags: ["coding", "testing"],
      videos: [
        {
          site: "youtube",
          id: "dQw4w9WgXcQ",
          title: "TDD with an agent",
          start: 90,
          thumbnail: null,
        },
        {
          site: "bilibili",
          id: "BV1GJ411x7h7",
          title: "TDD 教程",
          start: null,
          thumbnail: "https://i0.hdslb.com/bfs/archive/cover.jpg",
        },
      ],
    });
  });

  it("gives videos only to the skills they're listed for", () => {
    const [other] = build([{ path: "skills/grill-me", folder: "grill-me" }]);
    expect(other!.videos).toEqual([]);
  });

  it("copies only when every license file is an approved version", () => {
    const [unreviewed, symlink, extra] = build([
      // A new or changed file.
      { licenseFiles: [file("LICENSE", UNREVIEWED)] },
      // A link's SHA is that of the path it points to, so it can't count.
      { licenseFiles: [file("LICENSE", MIT, true)] },
      // An approved license, and next to the skill, a file nobody reviewed.
      {
        licenseFiles: [file("skills/tdd/TERMS.md", UNREVIEWED), rootMit],
      },
    ]);

    for (const item of [unreviewed, symlink, extra]) {
      expect(item).toMatchObject({ license: null, content: null });
    }
    // It still links to the nearest file, so people can read the terms.
    expect(extra!.licenseUrl).toBe(
      "https://github.com/someone/skills/blob/main/skills/tdd/TERMS.md",
    );
  });

  it("goes by the files nearest the skill, and every one above it", () => {
    const [own, mixed, restricted, noticeOnly] = build([
      // Apache next to the skill, a notice at the root: Apache.
      {
        folder: "docx",
        licenseFiles: [
          file("skills/docx/LICENSE.txt", APACHE),
          file("THIRD_PARTY_NOTICES.md", NOTICES),
        ],
      },
      // Two licenses that differ: neither is sure to apply.
      { licenseFiles: [file("skills/tdd/LICENSE", APACHE), rootMit] },
      // An approved license that doesn't allow copying.
      { licenseFiles: [file("skills/tdd/LICENSE", CC_BY_NC), rootMit] },
      // Only notices: no license at all.
      { licenseFiles: [file("THIRD_PARTY_NOTICES.md", NOTICES)] },
    ]);

    expect(own).toMatchObject({
      license: "Apache-2.0",
      licenseUrl:
        "https://github.com/someone/skills/blob/main/skills/docx/LICENSE.txt",
    });
    expect(own!.content).not.toBeNull();
    expect(mixed).toMatchObject({ license: null, content: null });
    expect(restricted).toMatchObject({
      license: null,
      content: null,
    });
    // A notice isn't offered as the skill's license.
    expect(noticeOnly).toMatchObject({
      license: null,
      content: null,
      licenseUrl: null,
    });
  });

  it("keeps a skill as a link when a file is approved as link only", () => {
    // Such as credits for text taken from another author.
    const [item] = build([
      { licenseFiles: [file("skills/tdd/CREDITS.md", CREDITS), rootMit] },
    ]);

    expect(item).toMatchObject({
      license: null,
      content: null,
      licenseUrl: "https://github.com/someone/skills/blob/main/LICENSE",
    });
    // It's been reviewed, so there's nothing to warn about.
    expect(
      unapprovedLicenseFiles(
        source,
        snapshot([
          { licenseFiles: [file("skills/tdd/CREDITS.md", CREDITS), rootMit] },
        ]),
      ),
    ).toEqual([]);
  });

  it("names a license that doesn't allow copying, without copying", () => {
    const [item] = build([{ licenseFiles: [file("LICENSE", CC_BY_NC)] }]);

    expect(item).toMatchObject({ license: "CC-BY-NC-4.0", content: null });
  });

  it("prefers the file named like LICENSE in the nearest folder", () => {
    const [item] = build([
      {
        licenseFiles: [
          // Counts for skills/tdd, the folder that holds LICENSES.
          file("skills/tdd/LICENSES/MIT.txt", MIT, false, "skills/tdd"),
          file("skills/tdd/NOTICE", NOTICES),
          file("skills/tdd/LICENSE", MIT),
          rootMit,
        ],
      },
    ]);
    expect(item!.licenseUrl).toBe(
      "https://github.com/someone/skills/blob/main/skills/tdd/LICENSE",
    );
  });

  it("keeps only a link when there's no license file", () => {
    const [item] = build([{ licenseFiles: [] }]);

    expect(item).toMatchObject({
      license: null,
      content: null,
      licenseUrl: null,
    });
  });

  it("keeps only a link when the SKILL.md states terms", () => {
    const [agrees, pointer, other, body] = build([
      {
        skillFile: "---\nname: tdd\nlicense: MIT\n---\nBody",
      },
      {
        // As anthropics/skills writes it, under its own LICENSE.txt.
        folder: "docx",
        skillFile:
          "---\nname: docx\nlicense: Complete terms in LICENSE.txt\n---\nBody",
        licenseFiles: [file("skills/docx/LICENSE.txt", APACHE)],
      },
      { skillFile: "---\nname: tdd\nlicense: Proprietary\n---\nBody" },
      { skillFile: `${skillFile("tdd", "Test first.")}\nAll rights reserved.` },
    ]);

    expect(agrees!.content).not.toBeNull();
    expect(pointer).toMatchObject({ license: "Apache-2.0" });
    expect(pointer!.content).not.toBeNull();
    for (const item of [other, body]) {
      expect(item).toMatchObject({ license: null, content: null });
    }
  });

  it("falls back to the folder's name, and tidies long descriptions", () => {
    const [bare, wordy] = build([
      { folder: "no-front-matter", skillFile: "# Just instructions" },
      { folder: "wordy", skillFile: skillFile("wordy", "word ".repeat(300)) },
    ]);

    expect(bare).toMatchObject({ name: "no-front-matter", description: "" });
    expect(wordy!.description).toHaveLength(1000);
    expect(wordy!.description.endsWith("…")).toBe(true);
  });

  it("never cuts an emoji in half", () => {
    // Cut by UTF-16 units, the emoji's two halves would straddle the cut.
    const description = `${"a".repeat(998)}😀 and more`;
    const [item] = build([{ skillFile: skillFile("tdd", description) }]);

    expect(item!.description).toBe(`${"a".repeat(998)}😀…`);
    expect(item!.description.isWellFormed()).toBe(true);
  });

  it("encodes unusual characters in links", () => {
    const [item] = buildItems(source, {
      ...snapshot([{ path: "skills/a b#c", folder: "a b#c" }]),
      branch: "dev/next",
    });

    expect(item!.url).toBe(
      "https://github.com/someone/skills/tree/dev/next/skills/a%20b%23c",
    );
  });
});

describe("unapprovedLicenseFiles", () => {
  it("lists each file that needs review once", () => {
    const terms = file("skills/TERMS.md", UNREVIEWED);
    const link = file("LICENSE.md", MIT, true);

    expect(
      unapprovedLicenseFiles(
        source,
        snapshot([
          { licenseFiles: [terms, rootMit] },
          { licenseFiles: [terms, link, rootMit] },
          {},
        ]),
      ),
    ).toEqual([terms, link]);
  });
});
