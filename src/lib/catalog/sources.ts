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
