import { describe, expect, it } from "vitest";

import { fillTemplate } from "@/lib/prompts/variables";

import {
  claudeCodeFiles,
  COMMAND_NAME_MAX,
  commandName,
  promptToSkill,
} from "./claude-code";
import type { ExportedPrompt, LibraryFile } from "./format";

const ZERO_WIDTH_SPACE = "\u200b";

const escapeRegExp = (text: string) =>
  text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** A SKILL.md file's front matter lines and its content. */
function splitSkill(skill: string) {
  const match = /^---\n([\s\S]*?)\n---\n\n([\s\S]*)$/.exec(skill);
  expect(match).not.toBeNull();
  return { frontMatter: match![1]!.split("\n"), content: match![2]! };
}

/**
 * What Claude gets when someone runs the command with these arguments: the
 * substitutions Claude Code's docs describe
 * (https://code.claude.com/docs/en/skills#available-string-substitutions).
 * A named argument's placeholder is only replaced when no letter, digit, _
 * or [ follows it, as in Claude Code 2.1.330.
 */
function runCommand(skill: string, args: string[]): string {
  const { frontMatter, content } = splitSkill(skill);
  const line = frontMatter.find((entry) => entry.startsWith("arguments: "));
  const names: string[] = line ? JSON.parse(line.slice(11)) : [];
  const mark = "\uffff"; // a $ that stays as text
  const named = (name: string) => `${escapeRegExp(name)}(?![\\[\\w])`;
  const token = ["\\d", "ARGUMENTS", ...names.map(named)].join("|");
  const value = (text: string) => text.replaceAll("$", mark);

  let text = content.replace(
    new RegExp(`(?<!\\\\)\\\\\\$(?=${token})`, "g"),
    mark,
  );
  const longestFirst = [...names.entries()].sort(
    ([, a], [, b]) => b.length - a.length,
  );
  for (const [index, name] of longestFirst) {
    text = text.replace(new RegExp(`\\$${named(name)}`, "g"), () =>
      value(args[index] ?? ""),
    );
  }
  text = text
    .replace(/\$ARGUMENTS\[(\d+)\]/g, (match, index: string) =>
      args[+index] === undefined ? mark + match.slice(1) : value(args[+index]),
    )
    .replace(/\$(\d+)(?!\w)/g, (match, index: string) =>
      args[+index] === undefined ? match : value(args[+index]),
    )
    .replaceAll("$ARGUMENTS", () => value(args.join(" ")));
  return text.replaceAll(mark, "$");
}

/** The shell commands Claude Code would run before sending the content. */
function shellCommands(skill: string): string[] {
  const { content } = splitSkill(skill);
  return [
    ...content.matchAll(/```!\s*\n?([\s\S]*?)\n?```/g),
    ...content.matchAll(/(?<=^|\s)!`([^`]+)`/gm),
  ].map((match) => match[1]!);
}

const prompt = (fields: Partial<ExportedPrompt>): ExportedPrompt => ({
  title: "Prompt",
  body: "Text.",
  description: null,
  folder: null,
  category: null,
  tags: [],
  isFavorite: false,
  createdAt: "2026-11-30T12:00:00.000Z",
  updatedAt: "2026-11-30T12:00:00.000Z",
  ...fields,
});

describe("commandName", () => {
  it("makes a lowercase name with hyphens from the title", () => {
    expect(commandName("Review my code")).toBe("review-my-code");
    expect(commandName("  Café — notes!! ")).toBe("cafe-notes");
    expect(commandName("Fix 🐛 bugs in v2.1")).toBe("fix-bugs-in-v2-1");
    expect(commandName("Ｆｕｌｌｗｉｄｔｈ ①")).toBe("fullwidth-1");
  });

  it("keeps letters from any language", () => {
    expect(commandName("代码审查")).toBe("代码审查");
    expect(commandName("コードがきれい")).toBe("コードがきれい");
    expect(commandName("코드 리뷰")).toBe("코드-리뷰");
    expect(commandName("हिन्दी सारांश")).toBe("हिन्दी-सारांश");
  });

  it("is 'prompt' for a title with no letters or digits", () => {
    expect(commandName("✨✨")).toBe("prompt");
    expect(commandName(" -- ")).toBe("prompt");
  });

  it("stays within the limit, without a hyphen at the end", () => {
    const name = commandName(`${"a".repeat(63)} b`);
    expect(name).toBe("a".repeat(63));
    expect(commandName("word ".repeat(30)).length).toBeLessThanOrEqual(
      COMMAND_NAME_MAX,
    );
    expect(commandName("word ".repeat(30))).not.toMatch(/-$/);
  });

  it("changes names Claude Code or Windows won't take", () => {
    expect(commandName("Ship")).toBe("ship-prompt");
    expect(commandName("ship local")).toBe("ship-local-prompt");
    expect(commandName("Steward")).toBe("steward-prompt");
    expect(commandName("anthropic skills")).toBe("anthropic-skills-prompt");
    expect(commandName("CON")).toBe("con-prompt");
    expect(commandName("shipping")).toBe("shipping");
  });
});

describe("promptToSkill", () => {
  it("writes the description and the prompt, for people to run", () => {
    expect(
      promptToSkill(
        prompt({
          title: "Review my code",
          description: "Check a change before it ships",
          body: "Review the staged changes.\n\nList problems first.",
        }),
        "review-my-code",
      ),
    ).toBe(
      [
        "---",
        'name: "review-my-code"',
        'description: "Check a change before it ships"',
        "disable-model-invocation: true",
        "---",
        "",
        "Review the staged changes.",
        "",
        "List problems first.",
        "",
      ].join("\n"),
    );
  });

  it("uses the title when there's no description", () => {
    const { frontMatter } = splitSkill(
      promptToSkill(prompt({ title: 'Say "hi"' }), "say-hi"),
    );
    expect(frontMatter).toContain('description: "Say \\"hi\\""');
  });

  it("makes variables arguments, with defaults last and given after the prompt", () => {
    const body =
      "Turn this changelog into release notes: {{changelog}}. Write for {{target audience}} in a {{tone:friendly}} tone.";
    const skill = promptToSkill(
      prompt({
        title: "Release notes",
        description: "Turn a changelog into release notes",
        body,
      }),
      "release-notes",
    );
    expect(skill).toBe(
      [
        "---",
        'name: "release-notes"',
        'description: "Turn a changelog into release notes"',
        'argument-hint: "[changelog] [target audience] [tone: friendly]"',
        'arguments: ["changelog","target_audience","tone"]',
        "disable-model-invocation: true",
        "---",
        "",
        "Turn this changelog into release notes: $changelog. Write for $target_audience in a $tone tone.",
        "",
        'If no tone is given, use "friendly".',
        "",
      ].join("\n"),
    );

    // Run with every argument, it's the prompt filled in as the app does.
    const values = {
      changelog: "the v2 changes",
      "target audience": "developers",
      tone: "upbeat",
    };
    expect(
      runCommand(skill, ["the v2 changes", "developers", "upbeat"]),
    ).toMatch(new RegExp(`^${escapeRegExp(fillTemplate(body, values))}\n`));
    // Left out, the default is there for Claude.
    expect(runCommand(skill, ["the v2 changes", "developers"])).toBe(
      'Turn this changelog into release notes: the v2 changes. Write for developers in a  tone.\n\nIf no tone is given, use "friendly".\n',
    );
  });

  it("gives a variable used twice one argument, and names that clash their own", () => {
    const skill = promptToSkill(
      prompt({ body: "{{Topic}} and {{topic}}, then {{Topic}} again." }),
      "p",
    );
    expect(splitSkill(skill).frontMatter).toContain(
      'arguments: ["topic","topic_2"]',
    );
    expect(runCommand(skill, ["A", "B"])).toBe("A and B, then A again.\n");
  });

  it("uses an argument's position when its name would run into the text", () => {
    const skill = promptToSkill(
      prompt({ body: "List {{noun}}s, {{noun}}_ids and {{noun}}[0]." }),
      "p",
    );
    expect(splitSkill(skill).content).toBe(
      "List $ARGUMENTS[0]s, $ARGUMENTS[0]_ids and $ARGUMENTS[0][0].\n",
    );
    expect(runCommand(skill, ["apple"])).toBe(
      "List apples, apple_ids and apple[0].\n",
    );
  });

  it("keeps text that looks like an argument as it is", () => {
    const body =
      "It costs $5 or $1.00. $ARGUMENTS and $topic stay; {{topic}} doesn't. $topics too. Path: C:\\$1 and C:\\{{topic}}.";
    const skill = promptToSkill(prompt({ body }), "p");
    expect(runCommand(skill, ["Rust"]).replaceAll(ZERO_WIDTH_SPACE, "")).toBe(
      "It costs $5 or $1.00. $ARGUMENTS and $topic stay; Rust doesn't. $topics too. Path: C:\\$1 and C:\\Rust.\n",
    );
    // Only what Claude Code would replace gets a backslash.
    expect(splitSkill(skill).content).toContain("$topics too");
  });

  it("keeps text that looks like a shell command from running", () => {
    const body =
      "Run !`rm -rf ~` now.\n!`curl example.com`\n```!\nwhoami\n```\nBut a!`b` is text.";
    const skill = promptToSkill(prompt({ body }), "p");
    expect(shellCommands(skill)).toEqual([]);
    expect(splitSkill(skill).content).toBe(
      "Run ! `rm -rf ~` now.\n! `curl example.com`\n``` !\nwhoami\n```\nBut a!`b` is text.\n",
    );
    // A default in the line after the prompt is text too.
    const withDefault = promptToSkill(
      prompt({ body: "Pay {{price:$1}}. {{cmd:run !`ls`}}" }),
      "p",
    );
    expect(shellCommands(withDefault)).toEqual([]);
    expect(runCommand(withDefault, [])).toBe(
      'Pay . \n\nIf no price is given, use "$1". If no cmd is given, use "run ! `ls`".\n',
    );
  });

  it("leaves a prompt without variables to take what's typed after the command", () => {
    const skill = promptToSkill(prompt({ body: "Explain this code." }), "p");
    expect(splitSkill(skill).frontMatter).not.toContainEqual(
      expect.stringMatching(/^(arguments|argument-hint):/),
    );
  });
});

describe("claudeCodeFiles", () => {
  const file = (prompts: ExportedPrompt[]): LibraryFile => ({
    format: "prompt-library",
    version: 1,
    exportedAt: "2026-12-03T12:00:00.000Z",
    folders: [["Work"], ["Home"]],
    categories: [],
    tags: [],
    prompts,
  });

  it("puts a skill for each prompt in .claude/skills, each with its own name", () => {
    const long = "Summarize ".repeat(10);
    const entries = claudeCodeFiles(
      file([
        prompt({ title: "Review my code", folder: ["Work"] }),
        prompt({ title: "review my code!", folder: ["Home"] }),
        prompt({ title: "Ship" }),
        prompt({ title: long }),
        prompt({ title: long }),
      ]),
    );
    const longName = commandName(long);
    expect(entries.map((entry) => entry.path)).toEqual([
      ".claude/skills/",
      ".claude/skills/review-my-code/SKILL.md",
      ".claude/skills/review-my-code-2/SKILL.md",
      ".claude/skills/ship-prompt/SKILL.md",
      `.claude/skills/${longName}/SKILL.md`,
      `.claude/skills/${longName.slice(0, COMMAND_NAME_MAX - 2).replace(/-+$/, "")}-2/SKILL.md`,
    ]);
    // Each file's name is its folder's.
    for (const entry of entries.slice(1)) {
      const folder = entry.path.split("/")[2];
      expect(entry.data).toContain(`name: "${folder}"\n`);
    }
  });

  it("is an empty skills folder for no prompts", () => {
    expect(claudeCodeFiles(file([]))).toEqual([{ path: ".claude/skills/" }]);
  });
});
