import { describe, expect, it } from "vitest";

import { parseSkillFile } from "./skill-file";

const file = (...lines: string[]) => lines.join("\n");

describe("parseSkillFile", () => {
  it("reads plain values and the body", () => {
    expect(
      parseSkillFile(
        file(
          "---",
          "name: grill-me",
          "description: A relentless interview to sharpen a plan or design.",
          "disable-model-invocation: true",
          "---",
          "",
          'Call the Skill tool with "grilling".',
        ),
      ),
    ).toEqual({
      frontMatter: {
        name: "grill-me",
        description: "A relentless interview to sharpen a plan or design.",
        "disable-model-invocation": "true",
      },
      rawFrontMatter: file(
        "name: grill-me",
        "description: A relentless interview to sharpen a plan or design.",
        "disable-model-invocation: true",
      ),
      body: 'Call the Skill tool with "grilling".',
    });
  });

  it("reads quoted values", () => {
    const { frontMatter } = parseSkillFile(
      file(
        "---",
        String.raw`description: "Use it for 'Word doc' files.\nNot for PDFs: \"no\"."`,
        "summary: 'It''s quick: really'",
        "---",
      ),
    );
    expect(frontMatter.description).toBe(
      "Use it for 'Word doc' files.\nNot for PDFs: \"no\".",
    );
    expect(frontMatter.summary).toBe("It's quick: really");
  });

  it("reads quoted values over several lines", () => {
    const { frontMatter } = parseSkillFile(
      file("---", 'description: "First line', '  goes on here."', "---"),
    );
    expect(frontMatter.description).toBe("First line goes on here.");
  });

  it("reads folded and literal blocks", () => {
    const { frontMatter } = parseSkillFile(
      file(
        "---",
        "description: >",
        "  Folded lines",
        "  join with spaces.",
        "",
        "  A blank line breaks.",
        "steps: |-",
        "  one",
        "  two",
        "name: after-blocks",
        "---",
      ),
    );
    expect(frontMatter).toEqual({
      description: "Folded lines join with spaces.\nA blank line breaks.\n",
      steps: "one\ntwo",
      name: "after-blocks",
    });
  });

  it("joins plain values that go on over indented lines", () => {
    const { frontMatter } = parseSkillFile(
      file(
        "---",
        "description: Starts here",
        "  and ends here.",
        "summary:",
        "  Starts on the next line.",
        "---",
      ),
    );
    expect(frontMatter).toEqual({
      description: "Starts here and ends here.",
      summary: "Starts on the next line.",
    });
  });

  it("skips lists and nested keys", () => {
    const { frontMatter } = parseSkillFile(
      file(
        "---",
        "name: tools",
        "allowed-tools:",
        "  - Read",
        "  - Bash",
        "metadata:",
        "  version: 2",
        "tags: [a, b]",
        "description: Still read.",
        "---",
      ),
    );
    expect(frontMatter).toEqual({ name: "tools", description: "Still read." });
  });

  it("handles Windows line breaks and a byte order mark", () => {
    const { frontMatter, body } = parseSkillFile(
      "\uFEFF---\r\nname: crlf\r\n---\r\nBody\r\n",
    );
    expect(frontMatter).toEqual({ name: "crlf" });
    expect(body).toBe("Body\n");
  });

  it("treats a file without front matter as all body", () => {
    expect(parseSkillFile("# Just text")).toEqual({
      frontMatter: {},
      rawFrontMatter: "",
      body: "# Just text",
    });
    // An opening fence with no closing one: no values, but everything after
    // the fence is kept as front matter, for build.ts to check.
    expect(parseSkillFile("---\nname: open\n\n# Skill")).toEqual({
      frontMatter: {},
      rawFrontMatter: "name: open\n\n# Skill",
      body: "---\nname: open\n\n# Skill",
    });
  });

  it("reads YAML's other fences and line breaks", () => {
    for (const text of [
      "---\nname: a\n...\nBody",
      "---\rname: a\r---\rBody",
      "--- # front matter\nname: a\n---\nBody",
    ]) {
      expect(parseSkillFile(text), JSON.stringify(text)).toEqual({
        frontMatter: { name: "a" },
        rawFrontMatter: "name: a",
        body: "Body",
      });
    }
  });

  it("leaves out values it can't read", () => {
    const { frontMatter } = parseSkillFile(
      file("---", 'description: "never closed', "name: kept", "---"),
    );
    // The unclosed quote swallows nothing it shouldn't: "name" still reads.
    expect(frontMatter).toEqual({ name: "kept" });
  });

  it("leaves comments out of plain values", () => {
    const { frontMatter } = parseSkillFile(
      file(
        "---",
        "name: tdd # the short name",
        "description: Test first,",
        "  # a comment line",
        "  then build.",
        "language: C# and F#",
        "---",
      ),
    );
    expect(frontMatter).toEqual({
      name: "tdd",
      description: "Test first, then build.",
      language: "C# and F#",
    });
  });

  it("reads block headers with an indent or a comment", () => {
    const { frontMatter } = parseSkillFile(
      file(
        "---",
        "description: > # folded",
        "  One",
        "  line.",
        "steps: |2-",
        "    indented",
        "  two",
        "---",
      ),
    );
    expect(frontMatter).toEqual({
      description: "One line.\n",
      steps: "  indented\ntwo",
    });
  });

  it("reads quoted values as YAML does", () => {
    const { frontMatter } = parseSkillFile(
      file(
        "---",
        "description:",
        '  "Review C# code: finds bugs"',
        'joined: "Reviews pull requests and \\',
        '  suggests fixes."',
        'escapes: "10\\_MB \\"quoted\\" \\U0001F680 \\x41"',
        "single: 'It''s here'",
        'unknown: "\\q"',
        'trailing: "MIT" or not',
        "---",
      ),
    );
    expect(frontMatter).toEqual({
      description: "Review C# code: finds bugs",
      joined: "Reviews pull requests and suggests fixes.",
      escapes: '10\u00A0MB "quoted" 🚀 A',
      single: "It's here",
    });
  });

  it("takes a block's indentation from its first line", () => {
    const { frontMatter } = parseSkillFile(
      file(
        "---",
        "description: |",
        "    Reviews code.",
        "  # TODO: shorten",
        "kept: |+",
        "  two",
        "",
        "---",
      ),
    );
    expect(frontMatter).toEqual({
      description: "Reviews code.\n",
      kept: "two\n\n",
    });
  });

  it("drops anchors and tags, and reads neither an alias nor a repeated key", () => {
    const { frontMatter } = parseSkillFile(
      file(
        "---",
        "name: &n grill-me",
        "description: !!str A tagged value.",
        "alias: *n",
        "license: Proprietary",
        "license: MIT",
        "---",
      ),
    );
    expect(frontMatter).toEqual({
      name: "grill-me",
      description: "A tagged value.",
    });
  });

  it("reads quoted keys and a space before the colon", () => {
    const { frontMatter } = parseSkillFile(
      file("---", '"license": Proprietary', "name : spaced", "---"),
    );
    expect(frontMatter).toEqual({ license: "Proprietary", name: "spaced" });
  });

  it("reads a very long block", () => {
    const { frontMatter } = parseSkillFile(
      `---\ndescription: |\n${"  x\n".repeat(150_000)}name: long\n---`,
    );
    expect(frontMatter.name).toBe("long");
    expect(frontMatter.description).toHaveLength(150_000 * 2);
  });

  it("stays quick on files written to be slow", () => {
    const started = performance.now();
    for (const text of [
      `---\nd: |\n  x\n${"\n".repeat(500_000)}  y\n---\n`,
      `---\nd: x\n ${" #".repeat(250_000)}\rx\n---\n`,
      `---\na:${" ".repeat(500_000)}\rx\n---\n`,
      `---\nw${" ".repeat(500_000)}x\n---\n`,
    ]) {
      parseSkillFile(text);
    }
    expect(performance.now() - started).toBeLessThan(2000);
  });
});
