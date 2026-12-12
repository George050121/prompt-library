// Reads the front matter of a skill's SKILL.md (PRO-57): the YAML block
// between `---` lines at the top, such as
//
//   ---
//   name: grill-me
//   description: A relentless interview to sharpen a plan or design.
//   ---
//
// Only top-level keys with text values are read, which is all Discover needs
// for a skill's name and description. That covers plain, quoted and block
// (`>` and `|`) values, and comments. Lists, nested keys and anything else it
// can't read are left out, never an error. build.ts doesn't rely on this to
// tell what a skill says about its license: it checks rawFrontMatter itself.
// Every step is linear, so a large file can't stall the sync.

export type SkillFile = {
  /** The front matter's text values, by key. */
  frontMatter: Record<string, string>;
  /**
   * The front matter as written, between the fences, one line per line. For
   * a file that opens a fence and never closes it, the rest of the file.
   */
  rawFrontMatter: string;
  /** Everything after the front matter. */
  body: string;
};

const OPENING_FENCE = /^---[ \t]*(?:#.*)?$/;
const CLOSING_FENCE = /^(?:---|\.\.\.)[ \t]*$/;

export function parseSkillFile(text: string): SkillFile {
  // YAML breaks lines at \r\n, \n or a lone \r.
  const lines = text.replace(/^\uFEFF/, "").split(/\r\n|\r|\n/);
  if (!OPENING_FENCE.test(lines[0] ?? "")) {
    return { frontMatter: {}, rawFrontMatter: "", body: text };
  }
  const end = lines.findIndex(
    (line, index) => index > 0 && CLOSING_FENCE.test(line),
  );
  if (end === -1) {
    return {
      frontMatter: {},
      rawFrontMatter: lines.slice(1).join("\n"),
      body: text,
    };
  }
  const frontMatter = lines.slice(1, end);
  let start = end + 1;
  while (start < lines.length && lines[start] === "") start++;
  return {
    frontMatter: parseFrontMatter(frontMatter),
    rawFrontMatter: frontMatter.join("\n"),
    body: lines.slice(start).join("\n"),
  };
}

// A key, plain or quoted, then a colon and a space or the end of the line.
const KEY = /^(?:"([^"\\]+)"|'([^']+)'|([A-Za-z0-9_-]+))[ \t]*:(?:[ \t](.*))?$/;

function parseFrontMatter(lines: string[]): Record<string, string> {
  const values = new Map<string, string | null>();
  let index = 0;
  while (index < lines.length) {
    const match = KEY.exec(lines[index]!);
    index++;
    if (!match) continue;
    const key = (match[1] ?? match[2] ?? match[3])!;
    // The lines that belong to this key: blank or indented ones.
    const rest: string[] = [];
    while (index < lines.length && /^(?:[ \t]|$)/.test(lines[index]!)) {
      rest.push(lines[index]!);
      index++;
    }
    // A key given twice is an error in YAML, so it's read as neither.
    values.set(
      key,
      values.has(key) ? null : readValue((match[4] ?? "").trim(), rest),
    );
  }
  return Object.fromEntries(
    [...values].filter((entry): entry is [string, string] => entry[1] !== null),
  );
}

// `|` or `>`, then an indentation digit and a chomping sign in either order.
const BLOCK = /^([|>])(?:([1-9])?([+-])?|([+-])([1-9]))(?:[ \t]+#.*)?$/;
// An anchor (&name) or a tag (!name, !!str) before a value.
const PROPERTIES = /^(?:[&!]\S*(?:[ \t]+|$))+/;

function readValue(written: string, rest: string[]): string | null {
  const first = written.replace(PROPERTIES, "");
  // An alias to another value, or a list or nested keys rather than text.
  if (/^[*[{]/.test(first)) return null;
  const block = BLOCK.exec(first);
  if (block) {
    const indent = Number(block[2] ?? block[5]) || null;
    return readBlock(
      block[1] === "|",
      block[3] ?? block[4] ?? "",
      indent,
      rest,
    );
  }
  if (first.startsWith('"')) return readDoubleQuoted([first, ...rest]);
  if (first.startsWith("'")) return readSingleQuoted([first, ...rest]);
  const start = withoutComment(first);
  const more = rest.map((line) => withoutComment(line.trim()));
  if (start === "") {
    // The value starts on the next line, if there's one.
    const at = more.findIndex((line) => line !== "");
    if (at === -1) return null;
    const next = more[at]!;
    if (/^-(?:\s|$)/.test(next) || KEY.test(next)) return null;
    const nextLine = rest[at]!.trim();
    if (nextLine.startsWith('"')) return readDoubleQuoted(rest.slice(at));
    if (nextLine.startsWith("'")) return readSingleQuoted(rest.slice(at));
  }
  // Plain text, which may go on over several lines. A line that held only a
  // comment is dropped; a blank one is a line break.
  const lines = [start];
  rest.forEach((line, index) => {
    if (more[index] !== "" || line.trim() === "") lines.push(more[index]!);
  });
  return fold(lines).trim() || null;
}

/** The text before a comment: a # at the start or after a space. */
function withoutComment(text: string): string {
  for (let index = 0; index < text.length; index++) {
    if (text[index] === "#" && (index === 0 || /\s/.test(text[index - 1]!))) {
      return text.slice(0, index).trimEnd();
    }
  }
  return text;
}

/** A `|` (literal) or `>` (folded) block, with its chomping indicator. */
function readBlock(
  literal: boolean,
  chomp: string,
  explicitIndent: number | null,
  lines: string[],
): string {
  // As in YAML, the first line with text sets the indentation, and the block
  // ends at a line with text that's indented less.
  const firstText = lines.find((line) => line.trim() !== "");
  if (firstText === undefined) return "";
  const indent = explicitIndent ?? /^[ \t]*/.exec(firstText)![0].length;
  const content: string[] = [];
  for (const line of lines) {
    if (line.trim() === "") {
      content.push("");
      continue;
    }
    if (/^[ \t]*/.exec(line)![0].length < indent) break;
    content.push(line.slice(indent).trimEnd());
  }
  const text = literal ? content.join("\n") : fold(content);
  if (chomp === "+") return `${text}\n`;
  // A loop rather than /\n+$/, which is slow on a long run of line breaks.
  let end = text.length;
  while (end > 0 && text[end - 1] === "\n") end--;
  const trimmed = text.slice(0, end);
  if (chomp === "-") return trimmed;
  return trimmed === "" ? "" : `${trimmed}\n`;
}

/** Joins lines with spaces; blank lines become line breaks, as in YAML. */
function fold(lines: string[]): string {
  let text = "";
  let pendingBreaks = 0;
  for (const line of lines) {
    if (line.trim() === "") {
      pendingBreaks++;
      continue;
    }
    if (text) text += pendingBreaks ? "\n".repeat(pendingBreaks) : " ";
    text += line;
    pendingBreaks = 0;
  }
  return text;
}

/** What may follow a closing quote: nothing, or a comment. */
const AFTER_QUOTE = /^[ \t]*(?:#.*)?$/;

function readDoubleQuoted(lines: string[]): string | null {
  // A line ending in a backslash goes on with no space.
  let joined = "";
  let pendingBreaks = 0;
  let escapedBreak = false;
  for (const raw of lines.map((line) => line.trim())) {
    if (raw === "") {
      pendingBreaks++;
      continue;
    }
    if (joined && !escapedBreak) {
      joined += pendingBreaks ? "\n".repeat(pendingBreaks) : " ";
    }
    pendingBreaks = 0;
    escapedBreak = /(?:^|[^\\])(?:\\\\)*\\$/.test(raw);
    joined += escapedBreak ? raw.slice(0, -1) : raw;
  }
  const end = closingQuote(joined, '"');
  if (end === -1 || !AFTER_QUOTE.test(joined.slice(end + 1))) return null;
  return unescapeDoubleQuoted(joined.slice(1, end));
}

const ESCAPES: Record<string, string> = {
  "0": "\0",
  a: "\x07",
  b: "\b",
  t: "\t",
  "\t": "\t",
  n: "\n",
  v: "\v",
  f: "\f",
  r: "\r",
  e: "\x1B",
  " ": " ",
  '"': '"',
  "/": "/",
  "\\": "\\",
  N: "\x85",
  _: "\xA0",
  L: "\u2028",
  P: "\u2029",
};
const HEX_LENGTH: Record<string, number> = { x: 2, u: 4, U: 8 };

/** YAML's double-quoted escapes, or null for one it doesn't have. */
function unescapeDoubleQuoted(text: string): string | null {
  let result = "";
  for (let index = 0; index < text.length; index++) {
    const char = text[index]!;
    if (char !== "\\") {
      result += char;
      continue;
    }
    const code = text[++index] ?? "";
    const length = HEX_LENGTH[code];
    if (length) {
      const hex = text.slice(index + 1, index + 1 + length);
      if (!new RegExp(`^[0-9a-fA-F]{${length}}$`).test(hex)) return null;
      const point = parseInt(hex, 16);
      if (point > 0x10ffff) return null;
      result += String.fromCodePoint(point);
      index += length;
    } else if (code in ESCAPES) {
      result += ESCAPES[code];
    } else {
      return null;
    }
  }
  return result;
}

function readSingleQuoted(lines: string[]): string | null {
  const joined = fold(lines.map((line) => line.trim()));
  const end = closingQuote(joined, "'");
  if (end === -1 || !AFTER_QUOTE.test(joined.slice(end + 1))) return null;
  return joined.slice(1, end).replaceAll("''", "'");
}

/** Where the quoted text that starts at 0 ends, or -1. */
function closingQuote(text: string, quote: '"' | "'"): number {
  for (let index = 1; index < text.length; index++) {
    const char = text[index];
    if (quote === '"' && char === "\\") {
      index++;
    } else if (char === quote) {
      // In single quotes, '' is an escaped quote.
      if (quote === "'" && text[index + 1] === "'") {
        index++;
        continue;
      }
      return index;
    }
  }
  return -1;
}
