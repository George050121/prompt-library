import { createZip, type ZipEntry } from "@/lib/zip";

import { type FolderPath, folderPathKey, type LibraryFile } from "./format";
import { promptToMarkdown } from "./markdown";

// A library as a zip of Markdown files: a folder for each folder, and a .md
// file for each prompt in it.

const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)$/i;

/**
 * A name that works as a file or folder name on Windows, macOS and Linux:
 * no slashes or other characters they reserve, and not too long.
 */
export function safeFileName(name: string): string {
  const safe = name
    .replace(/[/\\:*?"<>|\u0000-\u001f\u007f]/g, "-")
    .replace(/\s+/g, " ")
    .slice(0, 80)
    .replace(/^[\s.]+|[\s.]+$/g, "");
  if (!safe) return "Untitled";
  return RESERVED.test(safe) ? `${safe}-` : safe;
}

export function markdownZip(file: LibraryFile): Uint8Array<ArrayBuffer> {
  const entries: ZipEntry[] = [];
  // Names used in each zip folder, without case, so none overwrites another.
  const used = new Map<string, Set<string>>();
  const unique = (dir: string, name: string, extension: string) => {
    const names = used.get(dir) ?? new Set<string>();
    used.set(dir, names);
    let candidate = name;
    for (let n = 2; names.has(`${candidate}${extension}`.toLowerCase()); n++) {
      candidate = `${name} (${n})`;
    }
    names.add(`${candidate}${extension}`.toLowerCase());
    return `${dir}${candidate}${extension}`;
  };

  const dirs = new Map<string, string>();
  const dirFor = (path: FolderPath | null): string => {
    if (!path || path.length === 0) return "";
    const key = folderPathKey(path);
    const known = dirs.get(key);
    if (known !== undefined) return known;
    const parent = dirFor(path.slice(0, -1));
    const dir = `${unique(parent, safeFileName(path.at(-1)!), "")}/` as const;
    entries.push({ path: dir });
    dirs.set(key, dir);
    return dir;
  };

  for (const folder of file.folders) dirFor(folder);
  for (const prompt of file.prompts) {
    entries.push({
      path: unique(dirFor(prompt.folder), safeFileName(prompt.title), ".md"),
      data: promptToMarkdown(prompt),
    });
  }
  return createZip(entries, new Date(file.exportedAt));
}
