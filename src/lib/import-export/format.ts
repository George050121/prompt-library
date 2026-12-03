import { z } from "zod";

import { categoryNameSchema } from "@/lib/categories/schemas";
import { CATEGORY_COLORS } from "@/lib/category-colors";
import { FOLDER_LIMITS, folderNameSchema } from "@/lib/folders/schemas";
import { pluralize } from "@/lib/format";
import { PROMPT_LIMITS, promptTextSchema } from "@/lib/prompts/schemas";
import { tagNameSchema } from "@/lib/tags/names";

// The library file: what Export writes as JSON and Import reads back. Prompts
// refer to their folder, category and tags by name, and folders are paths of
// names from the top level, so a file can go into any library. Shared by the
// import page, which checks a file before sending it, and the server.

export const EXPORT_FORMAT = "prompt-library";
export const EXPORT_VERSION = 1;

export const IMPORT_LIMITS = {
  prompts: 2_000,
  folders: 1_000,
  categories: 200,
  tags: 2_000,
  /** The most text one import sends, in bytes: files or pasted text. */
  bytes: 8 * 1024 * 1024,
} as const;

/** A folder as the names from the top level down, such as ["Work", "Emails"]. */
export type FolderPath = string[];

/** A prompt as a library file has it. */
export type ExportedPrompt = {
  title: string;
  body: string;
  description: string | null;
  folder: FolderPath | null;
  category: string | null;
  tags: string[];
  isFavorite: boolean;
  createdAt: string;
  updatedAt: string;
};

export type LibraryFile = {
  format: typeof EXPORT_FORMAT;
  version: typeof EXPORT_VERSION;
  exportedAt: string;
  /** Parents before their subfolders, each parent's folders in order. */
  folders: FolderPath[];
  categories: { name: string; color: string }[];
  tags: string[];
  prompts: ExportedPrompt[];
};

const TOO_DEEP = `Folders can only nest ${FOLDER_LIMITS.depth} levels deep.`;

export const folderPathSchema = z
  .array(folderNameSchema)
  .min(1, "Give the folder a name.")
  .max(FOLDER_LIMITS.depth, TOO_DEEP);

// Dates the file gives are kept on new prompts. One that isn't a date is
// left out rather than failing the prompt.
const timestamp = z.iso.datetime({ offset: true }).optional().catch(undefined);

/**
 * A prompt to import. Fields left out are unknown, as with pasted text: a new
 * prompt gets the defaults, and a prompt it replaces keeps what it had.
 */
export const importPromptSchema = promptTextSchema.extend({
  folder: folderPathSchema.nullable().optional(),
  category: categoryNameSchema.nullable().optional(),
  tags: z
    .array(tagNameSchema)
    .max(PROMPT_LIMITS.tags, `Use at most ${PROMPT_LIMITS.tags} tags.`)
    .transform((names) => [...new Set(names)])
    .optional(),
  isFavorite: z.boolean().optional(),
  createdAt: timestamp,
  updatedAt: timestamp,
});

export const importCategorySchema = z.object({
  name: categoryNameSchema,
  // A color the app doesn't have is left out, and one is picked instead.
  color: z.enum(CATEGORY_COLORS).optional().catch(undefined),
});

/** What an import adds: a file's contents, checked, or prompts from text. */
export const importBundleSchema = z.object({
  folders: z
    .array(folderPathSchema)
    .max(
      IMPORT_LIMITS.folders,
      `Import up to ${IMPORT_LIMITS.folders.toLocaleString("en-US")} folders at a time.`,
    )
    .default([]),
  categories: z
    .array(importCategorySchema)
    .max(
      IMPORT_LIMITS.categories,
      `Import up to ${IMPORT_LIMITS.categories} categories at a time.`,
    )
    .default([]),
  tags: z
    .array(tagNameSchema)
    .max(
      IMPORT_LIMITS.tags,
      `Import up to ${IMPORT_LIMITS.tags.toLocaleString("en-US")} tags at a time.`,
    )
    .default([]),
  prompts: z
    .array(importPromptSchema)
    .max(
      IMPORT_LIMITS.prompts,
      `Import up to ${IMPORT_LIMITS.prompts.toLocaleString("en-US")} prompts at a time.`,
    ),
});

export type ImportPrompt = z.output<typeof importPromptSchema>;
export type ImportBundle = z.output<typeof importBundleSchema>;

/** What happens to a prompt whose title is already in its folder. */
export const DUPLICATE_OPTIONS = ["skip", "rename", "replace"] as const;
export type DuplicateOption = (typeof DUPLICATE_OPTIONS)[number];

export const importRequestSchema = z.object({
  bundle: importBundleSchema,
  duplicates: z.enum(DUPLICATE_OPTIONS),
});

export type ImportPreview = {
  /** Prompts whose title is already in their folder. */
  duplicates: { index: number; title: string }[];
  newFolders: FolderPath[];
  newCategories: string[];
  newTags: string[];
};

export type ImportResult = {
  /** New prompts, including renamed ones. */
  created: number;
  /** New prompts given a number because their title was taken. */
  renamed: number;
  /** Prompts in the library that were replaced and changed. */
  replaced: number;
  /** Prompts to replace that were the same already. */
  unchanged: number;
  skipped: number;
  folders: number;
  categories: number;
  tags: number;
};

/**
 * For JSON.parse: text without NUL characters, which Postgres can't store and
 * no prompt needs.
 */
export function withoutNul(_key: string, value: unknown): unknown {
  return typeof value === "string" ? value.replaceAll("\u0000", "") : value;
}

/** The version note on prompts an import creates or replaces. */
export const IMPORT_NOTE = "Imported";

/** A folder path for people: "Work / Emails". */
export function folderPathLabel(path: FolderPath): string {
  return path.join(" / ");
}

/** Folder paths compare without case, as folder names do. */
export function folderPathKey(path: FolderPath | null | undefined): string {
  return (path ?? []).map((name) => name.toLowerCase()).join("\u0000");
}

/** A JSON file, a zip of Markdown files, or a zip of Claude Code commands. */
export const EXPORT_TYPES = ["json", "markdown", "claude-code"] as const;
export type ExportType = (typeof EXPORT_TYPES)[number];

export const isExportType = (value: unknown): value is ExportType =>
  EXPORT_TYPES.includes(value as ExportType);

/**
 * The name of a downloaded export, such as "prompt-library-2026-11-30.json"
 * or, for a folder, "prompt-library-emails-2026-11-30.zip". Claude Code
 * commands are "prompt-library-claude-code-emails-2026-11-30.zip".
 */
export function exportFileName(
  type: ExportType,
  folderName: string | null,
  date: Date,
): string {
  const slug = (folderName ?? "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 40)
    .replace(/^-+|-+$/g, "");
  const day = date.toISOString().slice(0, 10);
  const extension = type === "json" ? "json" : "zip";
  const kind = type === "claude-code" ? "claude-code" : "";
  return (
    ["prompt-library", kind, slug, day].filter(Boolean).join("-") +
    `.${extension}`
  );
}

/** Where to download an export: the whole library, or one folder. */
export function exportHref(type: ExportType, folderId?: string): string {
  const params = new URLSearchParams({ type });
  if (folderId) params.set("folder", folderId);
  return `/api/export?${params}`;
}

/** "a, b and c". */
export function andList(items: string[]): string {
  return items.length <= 1
    ? (items[0] ?? "")
    : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
}

/** What an import did, in a sentence or two. */
export function importSummary(result: ImportResult): string {
  const { created, replaced, renamed } = result;
  const sentences: string[] = [];
  if (created > 0) sentences.push(`Imported ${pluralize(created, "prompt")}.`);
  if (replaced > 0) {
    sentences.push(`Replaced ${pluralize(replaced, "prompt")}.`);
  }
  if (created === 0 && replaced === 0) {
    const added = [
      [result.folders, "folder"],
      [result.categories, "category", "categories"],
      [result.tags, "tag"],
    ] as const;
    const parts = added
      .filter(([count]) => count > 0)
      .map(([count, singular, plural]) => pluralize(count, singular, plural));
    sentences.push(
      parts.length > 0 ? `Added ${andList(parts)}.` : "Nothing new to import.",
    );
  }
  if (renamed > 0) {
    sentences.push(
      renamed === 1
        ? "One was given a number, as its title was taken."
        : `${renamed.toLocaleString("en-US")} were given a number, as their titles were taken.`,
    );
  }
  const already = result.skipped + result.unchanged;
  if (already > 0) {
    sentences.push(
      `${pluralize(already, "prompt was", "prompts were")} already in your library.`,
    );
  }
  return sentences.join(" ");
}
