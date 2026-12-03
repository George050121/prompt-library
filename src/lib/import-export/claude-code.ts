import { findVariables, parseTemplate } from "@/lib/prompts/variables";
import { createZip, type ZipEntry } from "@/lib/zip";

import type { ExportedPrompt, LibraryFile } from "./format";

// Prompts as Claude Code commands: a zip to unzip at the top of a
// repository, with a skill for each prompt in .claude/skills/<name>/SKILL.md.
// Typing /<name> in Claude Code in that repository runs the prompt. Claude
// Code's docs recommend skills for new commands; files in .claude/commands/
// are the older format (https://code.claude.com/docs/en/skills).
//
//   ---
//   name: "release-notes"
//   description: "Turn a changelog into release notes"
//   argument-hint: "[changelog] [tone: friendly]"
//   arguments: ["changelog","tone"]
//   disable-model-invocation: true
//   ---
//
//   Turn this changelog into release notes: $changelog. Use a $tone tone.
//
//   If no tone is given, use "friendly".
//
// Variables become named arguments, those with a default last so they can be
// left out. Claude Code has no defaults, so a line after the prompt gives
// them. Only people run the commands: disable-model-invocation stops Claude
// from running one on its own. Folders aren't kept, as skills can't nest, so
// every name in an export is different.
//
// The prompt's text must reach Claude as it is, so anything in it that
// Claude Code would replace or run is escaped. Claude Code (2.1.330) replaces
// $ before a digit, before ARGUMENTS, and before an argument's name that
// isn't followed by a letter, digit, _ or [. A single \ before one of those
// keeps it as text. It runs !`command` at the start of a line or after a
// space, and ```! blocks, as shell commands.

/** The longest command name an export gives, in characters. */
export const COMMAND_NAME_MAX = 64;

/** Claude Code reads at most this many named arguments. */
const NAMED_ARGUMENTS_MAX = 64;

const ARGUMENT_NAME_MAX = 40;

// Names Claude Code doesn't load as a project's own command, and names
// Windows can't give a folder.
const RESERVED =
  /^(ship|ship-local|steward|anthropic-skills|con|prn|aux|nul|com\d|lpt\d)$/;

const ZERO_WIDTH_SPACE = "​";

/** Text cut to at most `max` characters, counting emoji and such as one. */
function truncate(text: string, max: number): string {
  return Array.from(text).slice(0, max).join("");
}

/**
 * A prompt's command name, from its title: lowercase letters and digits,
 * with hyphens between words, such as "review-my-code" for "Review my
 * code". Letters from any language are kept; accents on Latin letters are
 * dropped. "prompt" for a title with no letters or digits.
 */
export function commandName(title: string): string {
  const name = truncate(
    title
      .normalize("NFKD")
      .replace(/(\p{Script=Latin})\p{M}+/gu, "$1")
      .normalize("NFC")
      .toLowerCase()
      .replace(/[^\p{L}\p{M}\p{N}]+/gu, "-")
      .replace(/^-+/, ""),
    COMMAND_NAME_MAX,
  ).replace(/-+$/, "");
  if (!name) return "prompt";
  return RESERVED.test(name) ? `${name}-prompt` : name;
}

/** `name`, or `name-2`, `name-3`… if it's taken, still within the limit. */
function uniqueName(name: string, taken: Set<string>): string {
  let candidate = name;
  for (let n = 2; taken.has(candidate); n++) {
    const suffix = `-${n}`;
    const base = truncate(name, COMMAND_NAME_MAX - suffix.length).replace(
      /-+$/,
      "",
    );
    candidate = `${base}${suffix}`;
  }
  taken.add(candidate);
  return candidate;
}

/** A variable's argument name: "target audience" becomes "target_audience". */
function argumentName(variable: string): string {
  const name = truncate(
    variable
      .normalize("NFC")
      .toLowerCase()
      .replace(/[^\p{L}\p{M}\p{N}_]+/gu, "_")
      .replace(/^_+|_+$/g, ""),
    ARGUMENT_NAME_MAX,
  );
  return name || "value";
}

const escapeRegExp = (text: string) =>
  text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * The prompt as a SKILL.md file named `name`: the description, or else the
 * title, as its description, and its variables as arguments.
 */
export function promptToSkill(
  prompt: Pick<ExportedPrompt, "title" | "body" | "description">,
  name: string,
): string {
  const variables = findVariables(prompt.body);
  const ordered = [
    ...variables.filter((variable) => !variable.defaultValue),
    ...variables.filter((variable) => variable.defaultValue),
  ];
  const taken = new Set<string>();
  const args = ordered.map((variable, index) => {
    const base = argumentName(variable.name);
    let argument = base;
    for (let n = 2; taken.has(argument); n++) argument = `${base}_${n}`;
    taken.add(argument);
    return { variable, name: argument, index };
  });
  const byVariable = new Map(args.map((arg) => [arg.variable.name, arg]));
  const named = args.slice(0, NAMED_ARGUMENTS_MAX).map((arg) => arg.name);

  // A $ that Claude Code would replace with an argument.
  const placeholder = new RegExp(
    `\\$(?=${[
      "\\d",
      "ARGUMENTS",
      ...named.map((argument) => `${escapeRegExp(argument)}(?![\\[\\w])`),
    ].join("|")})`,
    "g",
  );
  const escape = (text: string) =>
    text
      // A \ that's in the text already would escape the one added, so a
      // zero-width space goes between them.
      .replace(placeholder, (_match, offset: number) =>
        text[offset - 1] === "\\" ? `${ZERO_WIDTH_SPACE}\\$` : "\\$",
      )
      // A space keeps a shell command as text, as Claude Code does itself.
      .replace(/(?<=^|\s)!`/gm, "! `")
      .replace(/```!/g, "``` !");

  const parts = parseTemplate(prompt.body);
  let body = "";
  parts.forEach((part, index) => {
    if (part.kind === "text") {
      body += escape(part.text);
      return;
    }
    const arg = byVariable.get(part.name)!;
    const next = parts[index + 1];
    const runsOn = next?.kind === "text" && /^[[\w]/.test(next.text);
    if (body.endsWith("\\")) body += ZERO_WIDTH_SPACE;
    // By position when its name would run into the text after it.
    body +=
      runsOn || arg.index >= NAMED_ARGUMENTS_MAX
        ? `$ARGUMENTS[${arg.index}]`
        : `$${arg.name}`;
  });

  const defaults = args
    .filter((arg) => arg.variable.defaultValue)
    .map(
      ({ variable }) =>
        `If no ${variable.name} is given, use "${variable.defaultValue}".`,
    );
  if (defaults.length > 0) body += `\n\n${escape(defaults.join(" "))}`;

  const lines = [
    "---",
    `name: ${JSON.stringify(name)}`,
    `description: ${JSON.stringify(prompt.description || prompt.title)}`,
  ];
  if (args.length > 0) {
    const hint = args.map(({ variable }) =>
      variable.defaultValue
        ? `[${variable.name}: ${variable.defaultValue}]`
        : `[${variable.name}]`,
    );
    lines.push(`argument-hint: ${JSON.stringify(hint.join(" "))}`);
    lines.push(`arguments: ${JSON.stringify(named)}`);
  }
  lines.push("disable-model-invocation: true", "---", "", body, "");
  return lines.join("\n");
}

/** The files in a Claude Code export: a skill for each prompt. */
export function claudeCodeFiles(file: LibraryFile): ZipEntry[] {
  const entries: ZipEntry[] = [{ path: ".claude/skills/" }];
  const taken = new Set<string>();
  for (const prompt of file.prompts) {
    const name = uniqueName(commandName(prompt.title), taken);
    entries.push({
      path: `.claude/skills/${name}/SKILL.md`,
      data: promptToSkill(prompt, name),
    });
  }
  return entries;
}

export function claudeCodeZip(file: LibraryFile): Uint8Array<ArrayBuffer> {
  return createZip(claudeCodeFiles(file), new Date(file.exportedAt));
}
