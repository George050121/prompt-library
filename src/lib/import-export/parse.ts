import { z } from "zod";

import { shorten } from "@/lib/format";
import { tagNameSchema } from "@/lib/tags/names";

import {
  EXPORT_FORMAT,
  EXPORT_VERSION,
  folderPathLabel,
  folderPathSchema,
  type ImportBundle,
  importBundleSchema,
  importCategorySchema,
  importPromptSchema,
  withoutNul,
} from "./format";
import {
  promptFromMarkdown,
  splitAtHeadings,
  titleFromFileName,
  titleFromText,
} from "./markdown";

// Reads what the import page is given (files, or pasted text) into prompts to
// import. Anything that can't be imported is listed as a problem rather than
// failing the rest, so the preview can show both.

export type ImportText = { name: string; text: string };

export type ParsedImport = {
  bundle: ImportBundle;
  /** What won't be imported, and why. */
  problems: string[];
  /** Why nothing can be imported, such as too many prompts. */
  error: string | null;
};

/** How pasted text becomes prompts: all one prompt, or one per heading. */
export const PASTE_SPLITS = ["none", "headings"] as const;
export type PasteSplit = (typeof PASTE_SPLITS)[number];

/** The file types the import page takes. */
export const IMPORT_FILE_TYPES = [".json", ".md", ".markdown", ".txt"];

// Only the outline is checked here; each folder, category, tag and prompt is
// checked on its own, so one bad prompt doesn't stop the others.
const libraryFileSchema = z.object({
  format: z.literal(EXPORT_FORMAT),
  version: z.number().int().min(1),
  folders: z.array(z.unknown()).default([]),
  categories: z.array(z.unknown()).default([]),
  tags: z.array(z.unknown()).default([]),
  prompts: z.array(z.unknown()),
});

const firstMessage = (error: z.ZodError) =>
  error.issues[0]?.message ?? "Something about it isn't right.";

/** Collects prompts and the rest from one or more sources. */
class Collector {
  readonly bundle: ImportBundle = {
    folders: [],
    categories: [],
    tags: [],
    prompts: [],
  };
  readonly problems: string[] = [];

  prompt(raw: unknown, label: string) {
    const fields = raw as { title?: unknown; body?: unknown } | null;
    if (typeof fields?.title !== "string" || typeof fields.body !== "string") {
      this.problems.push(`${label}: A prompt needs a title and text.`);
      return;
    }
    const parsed = importPromptSchema.safeParse(raw);
    if (parsed.success) this.bundle.prompts.push(parsed.data);
    else this.problems.push(`${label}: ${firstMessage(parsed.error)}`);
  }

  libraryFile(name: string, json: string) {
    let data: unknown;
    try {
      data = JSON.parse(json, withoutNul);
    } catch {
      this.problems.push(`${name} isn’t valid JSON.`);
      return;
    }
    const file = libraryFileSchema.safeParse(data);
    if (!file.success) {
      this.problems.push(`${name} isn’t a Prompt Library export.`);
      return;
    }
    if (file.data.version > EXPORT_VERSION) {
      this.problems.push(
        `${name} is from a newer version of Prompt Library, so it can’t be imported here.`,
      );
      return;
    }
    for (const raw of file.data.folders) {
      const parsed = folderPathSchema.safeParse(raw);
      if (parsed.success) this.bundle.folders.push(parsed.data);
      else {
        const label = Array.isArray(raw)
          ? `Folder “${shorten(folderPathLabel(raw.map(String)))}”`
          : "A folder";
        this.problems.push(`${label}: ${firstMessage(parsed.error)}`);
      }
    }
    for (const raw of file.data.categories) {
      const parsed = importCategorySchema.safeParse(raw);
      if (parsed.success) this.bundle.categories.push(parsed.data);
      else this.problems.push(`A category: ${firstMessage(parsed.error)}`);
    }
    for (const raw of file.data.tags) {
      const parsed = tagNameSchema.safeParse(raw);
      if (parsed.success) this.bundle.tags.push(parsed.data);
      else this.problems.push(`A tag: ${firstMessage(parsed.error)}`);
    }
    file.data.prompts.forEach((raw, index) => {
      const title = (raw as { title?: unknown } | null)?.title;
      const label =
        typeof title === "string" && title.trim()
          ? `“${shorten(title.trim())}”`
          : `Prompt ${index + 1} in ${name}`;
      this.prompt(raw, label);
    });
  }

  result(): ParsedImport {
    const { bundle } = this;
    // The same category or tag from two files counts once; the first wins.
    const seen = new Set<string>();
    bundle.categories = bundle.categories.filter((category) => {
      const key = category.name.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    bundle.tags = [...new Set(bundle.tags)];

    const checked = importBundleSchema.safeParse(bundle);
    return {
      bundle,
      problems: this.problems,
      error: checked.success ? null : firstMessage(checked.error),
    };
  }
}

/** Line breaks as "\n", however the file was saved. */
const unixLines = (text: string) =>
  text
    .replace(/^\uFEFF/, "")
    .replace(/\r\n?/g, "\n")
    .replaceAll("\u0000", "");

const isJson = (name: string) => /\.json$/i.test(name);
const isText = (name: string) => /\.(md|markdown|txt)$/i.test(name);

/**
 * Prompts from files: a Prompt Library export (.json), or Markdown and text
 * files, each one prompt.
 */
export function parseImportFiles(files: ImportText[]): ParsedImport {
  const collector = new Collector();
  for (const file of files) {
    if (isJson(file.name)) {
      collector.libraryFile(file.name, file.text);
    } else if (isText(file.name)) {
      collector.prompt(
        promptFromMarkdown(unixLines(file.text), titleFromFileName(file.name)),
        file.name,
      );
    } else {
      collector.problems.push(
        `${file.name}: Choose a .json, .md or .txt file.`,
      );
    }
  }
  return collector.result();
}

/**
 * Prompts from pasted text: one prompt, or one per "# heading". A pasted
 * Prompt Library export is read as one.
 */
export function parsePastedText(text: string, split: PasteSplit): ParsedImport {
  const collector = new Collector();
  const pasted = unixLines(text);
  const trimmed = pasted.trim();
  if (trimmed.startsWith("{") && trimmed.includes(`"${EXPORT_FORMAT}"`)) {
    collector.libraryFile("The pasted text", trimmed);
  } else if (split === "headings") {
    for (const { title, body } of splitAtHeadings(pasted)) {
      collector.prompt({ title, body }, `“${shorten(title)}”`);
    }
  } else if (trimmed) {
    // Blank lines around what was pasted aren't part of the prompt.
    const cleaned = pasted.replace(/^(?:[ \t]*\n)+/, "").trimEnd();
    const prompt = promptFromMarkdown(cleaned, titleFromText(cleaned));
    collector.prompt(prompt, `“${shorten(prompt.title)}”`);
  }
  return collector.result();
}
