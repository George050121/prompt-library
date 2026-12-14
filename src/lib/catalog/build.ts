// Turns what GitHub returned for a source into catalog items (PRO-57),
// applying the license rule. Pure, so it can be tested.
//
// A skill's SKILL.md is copied only when:
// - every license file from its folder up to the repo's root is a version
//   reviewed and approved in ./sources.ts, none is a symbolic link, and
//   none is approved as link only;
// - those that grant a license all grant the same one, which allows copying;
// - its SKILL.md says nothing about terms beyond one `license:` line that
//   agrees (./terms.ts);
// - and there's a license file to link to.
// Otherwise Discover keeps its name, description and a link.

import type { LicenseFile, RepoSnapshot, SkillSnapshot } from "./github";
import { frontMatterAllows, isCopyable, isLicenseFileName } from "./license";
import { parseSkillFile } from "./skill-file";
import { type CatalogSourceConfig, LINK_ONLY, NOTICE } from "./sources";
import { termsStatement } from "./terms";
import { type CatalogVideo, catalogVideo } from "./videos";

/** A catalog item's fields that come from its source. */
export type CatalogItemData = {
  path: string;
  name: string;
  description: string;
  content: string | null;
  license: string | null;
  url: string;
  licenseUrl: string | null;
  tags: string[];
  /** Videos on how to use it, from ./sources.ts. */
  videos: CatalogVideo[];
};

// Long enough for any real description; stops a runaway one filling a card.
const MAX_NAME = 100;
const MAX_DESCRIPTION = 1000;

export function buildItems(
  source: CatalogSourceConfig,
  snapshot: RepoSnapshot,
): CatalogItemData[] {
  return snapshot.skills.map((skill) => buildItem(source, snapshot, skill));
}

/**
 * The license files covering any of the source's skills that haven't been
 * approved in ./sources.ts, each once, for the sync to warn about.
 */
export function unapprovedLicenseFiles(
  source: CatalogSourceConfig,
  snapshot: RepoSnapshot,
): LicenseFile[] {
  const files = new Map<string, LicenseFile>();
  for (const skill of snapshot.skills) {
    for (const file of skill.licenseFiles) {
      if (!isApproved(source, file))
        files.set(`${file.path} ${file.sha}`, file);
    }
  }
  return [...files.values()];
}

function isApproved(source: CatalogSourceConfig, file: LicenseFile): boolean {
  return !file.symlink && Object.hasOwn(source.licenses, file.sha);
}

function buildItem(
  source: CatalogSourceConfig,
  snapshot: RepoSnapshot,
  skill: SkillSnapshot,
): CatalogItemData {
  const { frontMatter } = parseSkillFile(skill.skillFile);
  const github = (kind: "tree" | "blob", path: string) =>
    `https://github.com/${snapshot.repo}/${kind}/${encodePath(snapshot.branch)}/${encodePath(path)}`;

  const { license, licensePath } = coveringLicense(source, skill.licenseFiles);
  // What the SKILL.md says about its terms can only take copying away.
  const said =
    license === null
      ? null
      : termsStatement(skill.skillFile, (value) =>
          frontMatterAllows(value, license, licensePath),
        );

  return {
    path: skill.path,
    name: clip(oneLine(frontMatter.name ?? "") || skill.folder, MAX_NAME),
    description: clip(oneLine(frontMatter.description ?? ""), MAX_DESCRIPTION),
    // Copied only with a link to the license, which most licenses require.
    content:
      isCopyable(license) && licensePath && said === null
        ? skill.skillFile
        : null,
    license: said === null ? license : null,
    url: github("tree", skill.path),
    licenseUrl: licensePath ? github("blob", licensePath) : null,
    tags: [
      ...new Set([...source.tags, ...(source.itemTags?.[skill.folder] ?? [])]),
    ],
    videos: (source.itemVideos?.[skill.folder] ?? []).flatMap(
      (video) => catalogVideo(video) ?? [],
    ),
  };
}

/**
 * The license that covers a skill, and the file to link to for it. The
 * license is null unless every file is approved, none as link only, and
 * those that grant a license all grant the same one. The link goes to the
 * nearest license file either way, so people can read the terms.
 */
function coveringLicense(
  source: CatalogSourceConfig,
  files: LicenseFile[],
): { license: string | null; licensePath: string | null } {
  const review = (file: LicenseFile) =>
    isApproved(source, file) ? source.licenses[file.sha]! : null;
  // Notices and link-only files grant nothing, so they aren't offered as
  // the skill's license.
  const terms = files.filter(
    (file) => review(file) !== NOTICE && review(file) !== LINK_ONLY,
  );
  const unknown = { license: null, licensePath: nearest(terms)?.path ?? null };
  if (files.some((file) => review(file) === null || review(file) === LINK_ONLY))
    return unknown;
  const licenses = new Set(terms.map((file) => review(file)!));
  if (licenses.size !== 1) return unknown;
  return { license: [...licenses][0]!, licensePath: nearest(terms)!.path };
}

/**
 * The file to link to: in the nearest folder that has any (they come
 * nearest first), the one named like "LICENSE", else the first.
 */
function nearest(files: LicenseFile[]): LicenseFile | undefined {
  const folder = files[0]?.folder;
  const inFolder = files.filter((file) => file.folder === folder);
  return (
    inFolder.find((file) =>
      isLicenseFileName(file.path.slice(file.path.lastIndexOf("/") + 1)),
    ) ?? inFolder[0]
  );
}

/** Encodes each part of a path, keeping its slashes. */
function encodePath(path: string): string {
  return path.split("/").map(encodeURIComponent).join("/");
}

function oneLine(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/** Shortens text to `max` characters, never splitting one such as an emoji. */
function clip(text: string, max: number): string {
  const chars = Array.from(text);
  return chars.length > max
    ? `${chars
        .slice(0, max - 1)
        .join("")
        .trimEnd()}…`
    : text;
}
