// The copies people take from Discover (PRO-58): a prompt in their own
// library (Add to my library) and a Claude Code skill (Export). Both say who
// made it, where it came from and its license. Pure, so they can be tested.

import { commandName } from "@/lib/import-export/claude-code";
import { PROMPT_LIMITS } from "@/lib/prompts/schemas";
import type { ZipEntry } from "@/lib/zip";

import type { CatalogAuthor } from "./attribution";
import type { CatalogItemDetails } from "./discover";
import { parseSkillFile } from "./skill-file";

/** What a copy needs to know about a catalog item whose text it may copy. */
export type CopyableItem = {
  name: string;
  description: string;
  /** Its SKILL.md, front matter included, as published. */
  content: string;
  license: string | null;
  /** Its folder on GitHub. */
  url: string;
  licenseUrl: string | null;
  /** "owner/name" on GitHub. */
  repo: string;
  author: Pick<CatalogAuthor, "name" | "url">;
};

/**
 * What the copies need from an item Discover shows, or null when its license
 * doesn't let Prompt Library copy its text.
 */
export function copyableItem(item: CatalogItemDetails): CopyableItem | null {
  if (item.content === null) return null;
  return {
    name: item.name,
    description: item.description,
    content: item.content,
    license: item.license,
    url: item.url,
    licenseUrl: item.licenseUrl,
    repo: item.source.repo,
    author: item.author,
  };
}

/** Shortens text to `max` characters, never splitting one such as an emoji. */
function clip(text: string, max: number): string {
  const chars = Array.from(text);
  if (chars.length <= max) return text;
  if (max <= 1) return "";
  return `${chars
    .slice(0, max - 1)
    .join("")
    .trimEnd()}…`;
}

/**
 * Where an item came from, in two lines: "From mattpocock/skills by Matt
 * Pocock: <its folder>" and "License: MIT, <its license file>".
 */
export function creditLines(item: CopyableItem): string[] {
  const license = [item.license, item.licenseUrl].filter(Boolean).join(", ");
  return [
    `From ${item.repo} by ${item.author.name}: ${item.url}`,
    ...(license ? [`License: ${license}`] : []),
  ];
}

export type LibraryCopy = { title: string; body: string; description: string };

/**
 * The prompt Add to my library makes from an item: its name as the title,
 * its instructions (the SKILL.md after its front matter) as the text, and
 * its description followed by where it came from. A long description is cut
 * to fit; the credit isn't.
 */
export function libraryCopy(item: CopyableItem): LibraryCopy {
  const credit = creditLines(item).join("\n");
  const description = clip(
    item.description.trim(),
    PROMPT_LIMITS.description - credit.length - 2,
  );
  const instructions = parseSkillFile(item.content).body.trimEnd();
  return {
    title: clip(item.name.trim(), PROMPT_LIMITS.title) || "Untitled skill",
    // A SKILL.md that's all front matter is copied whole.
    body: instructions.trim() ? instructions : item.content,
    description: clip(
      description ? `${description}\n\n${credit}` : credit,
      PROMPT_LIMITS.description,
    ),
  };
}

/** The note on the first version of a copy in someone's library. */
export function libraryCopyNote(repo: string): string {
  return clip(`Copied from ${repo} on Discover`, PROMPT_LIMITS.note);
}

/** An item's command in Claude Code, and its folder in an export: "grill-me". */
export function skillName(item: Pick<CopyableItem, "name">): string {
  return commandName(item.name);
}

/**
 * The files of an item's Claude Code export, laid out as PRO-54's export of
 * prompts is, to unzip at the top of a repository: its SKILL.md exactly as
 * published, in .claude/skills/<name>/, and beside it a SOURCE.md that says
 * who made it, where it came from and its license.
 */
export function skillExportFiles(
  item: CopyableItem,
  exportedAt: Date,
): ZipEntry[] {
  const folder = `.claude/skills/${skillName(item)}`;
  return [
    { path: ".claude/skills/" },
    { path: `${folder}/SKILL.md`, data: item.content },
    { path: `${folder}/SOURCE.md`, data: sourceNote(item, exportedAt) },
  ];
}

function sourceNote(item: CopyableItem, exportedAt: Date): string {
  const license = [item.license ?? "Not confirmed", item.licenseUrl]
    .filter(Boolean)
    .join(", ");
  return [
    `# ${item.name}`,
    "",
    ...(item.description ? [item.description, ""] : []),
    `- Author: ${item.author.name}, ${item.author.url}`,
    `- Source: ${item.url}`,
    `- License: ${license}`,
    "",
    `Exported from Discover in Prompt Library on ${exportedAt.toISOString().slice(0, 10)}.`,
    "SKILL.md is exactly as published. If it uses other files, such as",
    "scripts, get them from the source.",
    "",
  ].join("\n");
}
