// The catalog (PRO-57): the public skills and prompts on Discover, picked by
// hand. Adding a source is a pull request that changes this file. A daily job
// (./sync.ts) reads each one from GitHub: the skills, the repo's stars and
// which license files cover each skill. Discover copies a skill's text only
// when every one of those files has been reviewed here and allows it, and
// always credits the author and links to the source.
//
// Before adding a source, check that it's worth recommending, that it's kept
// up, and what its license lets us do. Read its skills too: the check of
// each SKILL.md (./terms.ts) catches terms stated in common ways, in
// English and the languages it lists, not every way. A source that writes
// in another language needs that language's wording added there first.
// Then review its license files:
//
// 1. Run the sync. It warns about each file that may hold terms and isn't
//    approved yet, with its path and git blob SHA. (`git hash-object <file>`
//    gives the same SHA for a file you have.)
// 2. Read each one at that commit, and approve it under `licenses`:
//    - with the license's SPDX id, only if it's the whole, unchanged text of
//      that license (filled-in names and years are fine) and adds no terms;
//    - as NOTICE, if it grants nothing, adds no terms and says nothing about
//      any skill's text, such as notices for software bundled with skills;
//    - as LINK_ONLY for anything else, such as credits for text taken from
//      someone else: the skills it covers stay links, without a warning.
// 3. A file that changes gets a new SHA, so its skills go back to a link,
//    with a warning, until the new version is reviewed.
// 4. Check how many skills the sync copied. A skill whose license files
//    grant different licenses stays a link, without a warning.
//
// Videos (PRO-60) that show how to use a skill go under `itemVideos`, from
// YouTube or Bilibili, picked by hand like the sources: prefer the skill's
// author, and watch it first. They show up on Discover after the next sync.

import type { CatalogVideoConfig } from "./videos";

export type CatalogSourceConfig = {
  /** Stays the same for good: it's saved in the database. */
  key: string;
  /** "owner/name" on GitHub. */
  repo: string;
  /**
   * Folders in the repo whose subfolders are skills: each subfolder with a
   * SKILL.md directly in it is one item. Other subfolders are skipped.
   */
  folders: string[];
  /** Subfolders of those folders to leave out, by name. */
  exclude?: string[];
  author: { name: string; url: string };
  /** Workflow tags for every item from this source, such as "coding". */
  tags: string[];
  /** More tags for some items, by subfolder name. */
  itemTags?: Record<string, string[]>;
  /**
   * Videos that show how to use some items, by subfolder name. Their page
   * plays the first and lists the rest. See ./videos.ts.
   */
  itemVideos?: Record<string, CatalogVideoConfig[]>;
  /**
   * License files reviewed by hand, by git blob SHA: the SPDX id of the
   * license each one grants, NOTICE or LINK_ONLY. A skill's text is copied
   * only when every license file from its folder up to the repo's root is
   * listed here, none is LINK_ONLY, and those that grant a license all
   * grant the same one, which allows copying.
   */
  licenses: Record<string, string>;
};

/**
 * What `licenses` says about a file that grants nothing, adds no terms and
 * says nothing about any skill's text.
 */
export const NOTICE = "notice";
/** What `licenses` says about a file that means its skills stay links. */
export const LINK_ONLY = "link only";

export const CATALOG_SOURCES: CatalogSourceConfig[] = [
  {
    // Matt Pocock's everyday engineering skills. MIT.
    key: "mattpocock-skills",
    repo: "mattpocock/skills",
    // Leaves out skills/deprecated and skills/in-progress.
    folders: ["skills/engineering", "skills/productivity", "skills/misc"],
    author: { name: "Matt Pocock", url: "https://github.com/mattpocock" },
    tags: ["coding"],
    itemTags: {
      "grill-me": ["planning"],
      grilling: ["planning"],
      "to-spec": ["planning"],
      "to-tickets": ["planning"],
      "domain-modeling": ["planning"],
      "code-review": ["review"],
      pr: ["review"],
      tdd: ["testing"],
      "diagnosing-bugs": ["debugging"],
      triage: ["debugging"],
      teach: ["learning"],
      "writing-for-agents": ["writing"],
      handoff: ["writing"],
    },
    // Matt's own videos, from where the skill starts in those about several,
    // and one in Chinese on Bilibili.
    itemVideos: {
      "grill-me": [
        {
          title: "5 Claude Code skills I use every single day",
          url: "https://www.youtube.com/watch?v=EJyuu6zlQCg",
          // The chapter "1:18 /grill-me".
          start: 78,
        },
        {
          title:
            "17 万星 skills 里最火的一个：grill-me - 动手之前，先被 AI 问明白",
          url: "https://www.bilibili.com/video/BV18pKy6oESJ",
          thumbnail:
            "https://i0.hdslb.com/bfs/archive/3050f9e1be69b79183e0f1eea25791e0086feea2.jpg",
        },
      ],
      tdd: [
        {
          title: "Red Green Refactor is OP With Claude Code",
          url: "https://www.youtube.com/watch?v=hYZdIwFIy-c",
        },
        {
          title: "5 Claude Code skills I use every single day",
          url: "https://www.youtube.com/watch?v=EJyuu6zlQCg",
          // The chapter "8:29 /tdd".
          start: 509,
        },
      ],
      "to-spec": [
        {
          title:
            "New Skills! v1.1 brings /wayfinder, /research, /implement, /to-spec, /to-tickets",
          url: "https://www.youtube.com/watch?v=A8mokin_YOs",
          // The chapter "0:37 /to-spec, /to-tickets".
          start: 37,
        },
      ],
      "to-tickets": [
        {
          title:
            "New Skills! v1.1 brings /wayfinder, /research, /implement, /to-spec, /to-tickets",
          url: "https://www.youtube.com/watch?v=A8mokin_YOs",
          start: 37,
        },
      ],
      pr: [
        {
          title: "New Skills! v1.3 brings /pr, /implement-spec, and /retro",
          url: "https://www.youtube.com/watch?v=BsJGo1wFTvQ",
          // The chapter "4:54 PR skill".
          start: 294,
        },
      ],
      triage: [
        {
          title: "Burn through the backlog from hell with /triage",
          url: "https://www.youtube.com/watch?v=MzWIIlx0Gpc",
        },
      ],
      teach: [
        {
          title: "Learn anything with the /teach skill",
          url: "https://www.youtube.com/watch?v=s5T5oQJcJ6U",
        },
      ],
      "writing-for-agents": [
        {
          title:
            "New Skills! v1.2 brings /wait-what, /writing-for-agents, and fixes /grill-me",
          url: "https://www.youtube.com/watch?v=gaDdrDdczO4",
          // The chapter "6:27 Writing for agents skill".
          start: 387,
        },
      ],
      handoff: [
        {
          title: "/handoff is my new favourite skill",
          url: "https://www.youtube.com/watch?v=dtAJ2dOd3ko",
        },
      ],
    },
    licenses: {
      // LICENSE: the MIT License, "Copyright (c) 2026 Matt Pocock".
      f1dd2c09108dde1a5f56097cee8461b3ea834499: "MIT",
      // skills/engineering/pr/CREDITS.md: part of the pr skill is copied
      // from another author's skill, so it stays a link.
      "5314bda2fa6005e264c9b5c1de7c425e719dc91f": LINK_ONLY,
    },
  },
  {
    // Anthropic's example skills. The repo has no license of its own; each
    // skill's LICENSE.txt decides.
    key: "anthropic-skills",
    repo: "anthropics/skills",
    folders: ["skills"],
    author: { name: "Anthropic", url: "https://github.com/anthropics" },
    tags: [],
    itemTags: {
      docx: ["documents"],
      pdf: ["documents"],
      pptx: ["documents"],
      xlsx: ["documents"],
      "doc-coauthoring": ["writing", "documents"],
      "internal-comms": ["writing"],
      "frontend-design": ["coding", "design"],
      "canvas-design": ["design"],
      "algorithmic-art": ["design"],
      "theme-factory": ["design"],
      "brand-guidelines": ["design"],
      "web-artifacts-builder": ["coding"],
      "webapp-testing": ["coding", "testing"],
      "mcp-builder": ["coding"],
      "claude-api": ["coding"],
      "skill-creator": ["writing"],
    },
    // Anthropic's own video, and a hands-on one in Chinese on Bilibili.
    itemVideos: {
      "skill-creator": [
        {
          title: "Creating custom Skills with Claude",
          url: "https://www.youtube.com/watch?v=kS1MJFZWMq4",
        },
        {
          title: "一天一个skill系列之skill-creator的使用",
          url: "https://www.bilibili.com/video/BV1EiDFBxERD",
          thumbnail:
            "https://i2.hdslb.com/bfs/archive/bea94a80604bc4cd2c8c5cc32b14b76ae2da52f8.jpg",
        },
      ],
    },
    licenses: {
      // skills/*/LICENSE.txt, three versions of the Apache License 2.0:
      // the appendix filled in with "Copyright 2026 Anthropic, PBC.",
      "4f881c52d1f72f4cfb720e339e2d35c3058d01a9": "Apache-2.0",
      // the appendix as a blank template,
      "7a4a3ea2424c09fbe48d455aed1eaa94d9124835": "Apache-2.0",
      // and no appendix.
      f433b1a53f5b830a205fd2df78e2b34974656c7b: "Apache-2.0",
      // THIRD_PARTY_NOTICES.md: attribution for software bundled with some
      // skills. It grants no license to any skill's text.
      ffef92c48b351a3ed036556ed32dda934e8cf41a: NOTICE,
    },
  },
];
