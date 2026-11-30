import { shorten } from "@/lib/format";
import { PROMPT_LIMITS } from "@/lib/prompts/schemas";

import type { ExportedPrompt } from "./format";

// Prompts as Markdown: the text, after "front matter" with the title,
// description, category and tags, as many Markdown apps write it:
//
//   ---
//   title: "Summarize an article"
//   tags: ["reading", "summaries"]
//   ---
//
//   Summarize this article in three bullet points: {{article}}
//
// Values are written as JSON, which YAML also reads. Reading takes the usual
// YAML forms too, such as unquoted text and lists on their own lines.

/** A prompt read from Markdown, not checked yet. */
export type MarkdownPrompt = {
  title: string;
  body: string;
  description?: string;
  category?: string;
  tags?: string[];
  isFavorite?: boolean;
  createdAt?: string;
  updatedAt?: string;
};

/** A prompt as a Markdown file. */
export function promptToMarkdown(prompt: ExportedPrompt): string {
  const lines = ["---", `title: ${JSON.stringify(prompt.title)}`];
  if (prompt.description) {
    lines.push(`description: ${JSON.stringify(prompt.description)}`);
  }
  if (prompt.category) {
    lines.push(`category: ${JSON.stringify(prompt.category)}`);
  }
  if (prompt.tags.length > 0)
    lines.push(`tags: ${JSON.stringify(prompt.tags)}`);
  if (prompt.isFavorite) lines.push("favorite: true");
  lines.push(`created: ${prompt.createdAt}`, `updated: ${prompt.updatedAt}`);
  lines.push("---", "", prompt.body);
  return lines.join("\n");
}

type FrontMatterValue = string | boolean | string[];

/** One value: quoted, a list in brackets, true or false, or plain text. */
function readValue(raw: string): FrontMatterValue {
  if (raw.startsWith('"')) {
    try {
      return String(JSON.parse(raw));
    } catch {
      return raw.replace(/^"|"$/g, "");
    }
  }
  if (raw.startsWith("'") && raw.endsWith("'") && raw.length > 1) {
    return raw.slice(1, -1).replaceAll("''", "'");
  }
  if (raw.startsWith("[") && raw.endsWith("]")) {
    try {
      const list: unknown = JSON.parse(raw);
      if (Array.isArray(list)) return list.map(String);
    } catch {
      // A YAML list like [one, 'two'], which isn't JSON.
    }
    return raw
      .slice(1, -1)
      .split(",")
      .map((item) => readValue(item.trim()))
      .filter((item): item is string => typeof item === "string" && !!item);
  }
  if (/^(true|yes)$/i.test(raw)) return true;
  if (/^(false|no)$/i.test(raw)) return false;
  return raw;
}

function readFields(block: string): Map<string, FrontMatterValue> {
  const fields = new Map<string, FrontMatterValue>();
  const lines = block.split("\n");
  for (let index = 0; index < lines.length; index++) {
    const match = /^([A-Za-z_][\w-]*)[ \t]*:(.*)$/.exec(lines[index]!);
    if (!match) continue;
    const key = match[1]!.toLowerCase();
    const raw = match[2]!.trim();
    if (raw !== "") {
      fields.set(key, readValue(raw));
      continue;
    }
    // A list with an item on each line: "  - reading".
    const items: string[] = [];
    while (/^\s*-\s/.test(lines[index + 1] ?? "")) {
      const item = readValue(lines[++index]!.replace(/^\s*-\s+/, "").trim());
      if (typeof item === "string" && item) items.push(item);
    }
    fields.set(key, items);
  }
  return fields;
}

/**
 * Splits off the front matter: the fields, and the text after it. Null if
 * the text doesn't start with front matter.
 */
export function splitFrontMatter(
  text: string,
): { fields: Map<string, FrontMatterValue>; body: string } | null {
  const match = /^---[ \t]*\n(?:([\s\S]*?)\n)?---[ \t]*(?:\n|$)/.exec(text);
  if (!match) return null;
  // Leave out the blank line that separates the front matter from the text.
  const body = text.slice(match[0].length).replace(/^\n/, "");
  return { fields: readFields(match[1] ?? ""), body };
}

const text = (value: FrontMatterValue | undefined) =>
  typeof value === "string" && value ? value : undefined;

/** Tags as a list, or as one line separated by commas or spaces. */
function tagList(value: FrontMatterValue | undefined): string[] | undefined {
  if (Array.isArray(value)) return value;
  if (typeof value === "string") return value.split(/[\s,]+/).filter(Boolean);
  return undefined;
}

/**
 * A prompt from Markdown or plain text. Front matter, if there is any, gives
 * its title and details; without it the title is `fallbackTitle`.
 */
export function promptFromMarkdown(
  markdown: string,
  fallbackTitle: string,
): MarkdownPrompt {
  const front = splitFrontMatter(markdown);
  if (!front) return { title: fallbackTitle, body: markdown };
  const { fields } = front;
  const favorite = fields.get("favorite");
  return {
    title:
      text(fields.get("title")) ?? text(fields.get("name")) ?? fallbackTitle,
    body: front.body,
    description: text(fields.get("description")),
    category: text(fields.get("category")),
    tags: tagList(fields.get("tags")),
    isFavorite: typeof favorite === "boolean" ? favorite : undefined,
    createdAt: text(fields.get("created")) ?? text(fields.get("createdat")),
    updatedAt: text(fields.get("updated")) ?? text(fields.get("updatedat")),
  };
}

/** A title from the first line of some text, without a heading's "#". */
export function titleFromText(value: string): string {
  const line = value
    .split("\n")
    .map((candidate) => candidate.replace(/^\s*#+\s*/, "").trim())
    .find(Boolean);
  return shorten(line ?? "", 80);
}

/** A title from a file name: the name without its extension. */
export function titleFromFileName(name: string): string {
  const base = name.replace(/\.[^.]+$/, "").trim() || name;
  return shorten(base, PROMPT_LIMITS.title);
}

/** Removes blank lines at the start and whitespace at the end. */
const trimBlankLines = (value: string) =>
  value.replace(/^(?:[ \t]*\n)+/, "").trimEnd();

/**
 * Splits text into prompts at each top-level heading ("# Title"), which
 * becomes the prompt's title. Headings inside code blocks don't count. Text
 * before the first heading is a prompt too, titled from its first line.
 */
export function splitAtHeadings(
  value: string,
): { title: string; body: string }[] {
  const sections: { title: string | null; lines: string[] }[] = [
    { title: null, lines: [] },
  ];
  let fence: string | null = null;
  for (const line of value.split("\n")) {
    const fenceMark = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1]?.[0];
    if (fenceMark && (fence === null || fence === fenceMark)) {
      fence = fence === null ? fenceMark : null;
    }
    const heading =
      fence === null && !fenceMark
        ? /^#[ \t]+(.+?)(?:[ \t]+#+)?[ \t]*$/.exec(line)
        : null;
    if (heading) {
      sections.push({ title: heading[1]!, lines: [] });
    } else {
      sections.at(-1)!.lines.push(line);
    }
  }
  return sections.flatMap(({ title, lines }) => {
    const body = trimBlankLines(lines.join("\n"));
    if (title !== null) return [{ title, body }];
    return body ? [{ title: titleFromText(body), body }] : [];
  });
}
