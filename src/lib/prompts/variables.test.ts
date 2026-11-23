import { describe, expect, it } from "vitest";

import {
  fillTemplate,
  fillTemplateParts,
  findVariables,
  parseTemplate,
  VARIABLE_NAME_MAX,
} from "./variables";

describe("parseTemplate", () => {
  it("splits a prompt into text and variables", () => {
    expect(
      parseTemplate("Write to {{name}} about {{topic:the launch}}."),
    ).toEqual([
      { kind: "text", text: "Write to " },
      { kind: "variable", text: "{{name}}", name: "name", defaultValue: null },
      { kind: "text", text: " about " },
      {
        kind: "variable",
        text: "{{topic:the launch}}",
        name: "topic",
        defaultValue: "the launch",
      },
      { kind: "text", text: "." },
    ]);
  });

  it("handles variables at the edges, side by side, and no variables at all", () => {
    expect(parseTemplate("{{a}}{{b}}").map((part) => part.kind)).toEqual([
      "variable",
      "variable",
    ]);
    expect(parseTemplate("No blanks here.")).toEqual([
      { kind: "text", text: "No blanks here." },
    ]);
    expect(parseTemplate("")).toEqual([]);
  });

  it("tidies spaces in names and defaults", () => {
    expect(parseTemplate("{{  target   audience : developers  }}")).toEqual([
      {
        kind: "variable",
        text: "{{  target   audience : developers  }}",
        name: "target audience",
        defaultValue: "developers",
      },
    ]);
  });

  it("keeps everything after the first colon as the default", () => {
    expect(findVariables("{{time:9:30 AM}} {{note:}}")).toEqual([
      { name: "time", defaultValue: "9:30 AM" },
      { name: "note", defaultValue: "" },
    ]);
  });

  it("leaves malformed variables as plain text", () => {
    const malformed = [
      "{{}}",
      "{{   }}",
      "{{:default}}",
      "{{1st}}",
      "{{user.name}}",
      "{{#each items}}",
      "{{name",
      "{name}",
      "{{na\nme}}",
      `{{${"x".repeat(VARIABLE_NAME_MAX + 1)}}}`,
    ];
    for (const text of malformed) {
      expect(parseTemplate(text), text).toEqual([{ kind: "text", text }]);
    }
  });

  it("finds the variable inside extra braces", () => {
    expect(parseTemplate("{{{name}}}")).toEqual([
      { kind: "text", text: "{" },
      { kind: "variable", text: "{{name}}", name: "name", defaultValue: null },
      { kind: "text", text: "}" },
    ]);
  });

  it("allows letters from any language, digits, underscores and hyphens", () => {
    expect(
      findVariables("{{pain_point}} {{first-name}} {{日付}} {{step2}}").map(
        (variable) => variable.name,
      ),
    ).toEqual(["pain_point", "first-name", "日付", "step2"]);
  });
});

describe("findVariables", () => {
  it("lists each variable once, in order, with the first default it's given", () => {
    expect(
      findVariables(
        "{{tone}} {{topic}} {{tone:formal}} {{tone:casual}} {{Topic}}",
      ),
    ).toEqual([
      { name: "tone", defaultValue: "formal" },
      { name: "topic", defaultValue: null },
      // Names are case-sensitive.
      { name: "Topic", defaultValue: null },
    ]);
  });
});

describe("fillTemplate", () => {
  const prompt = "Dear {{name}},\nTone: {{tone:friendly}}.\nP.S. {{name}}";

  it("fills every use of a variable with its value", () => {
    expect(fillTemplate(prompt, { name: "Ada", tone: "formal" })).toBe(
      "Dear Ada,\nTone: formal.\nP.S. Ada",
    );
  });

  it("uses the default for a missing or empty value", () => {
    expect(fillTemplate(prompt, { name: "Ada" })).toBe(
      "Dear Ada,\nTone: friendly.\nP.S. Ada",
    );
    expect(fillTemplate(prompt, { name: "Ada", tone: "   " })).toBe(
      "Dear Ada,\nTone: friendly.\nP.S. Ada",
    );
  });

  it("gives every use of a variable the default from any one of them", () => {
    expect(fillTemplate("{{tone}} / {{tone:calm}}", {})).toBe("calm / calm");
  });

  it("leaves a variable with no value and no default as written", () => {
    expect(fillTemplate(prompt, {})).toBe(
      "Dear {{name}},\nTone: friendly.\nP.S. {{name}}",
    );
  });

  it("fills an empty default with nothing", () => {
    expect(fillTemplate("Notes:{{extra:}}", {})).toBe("Notes:");
  });

  it("inserts values exactly as typed, without filling them in again", () => {
    expect(
      fillTemplate("{{a}} | {{b}}", { a: "$1 and $&", b: "{{a}}\nline two" }),
    ).toBe("$1 and $& | {{a}}\nline two");
  });

  it("ignores values for variables the prompt doesn't have, and Object's own keys", () => {
    expect(fillTemplate("{{constructor}} {{toString}}", { other: "x" })).toBe(
      "{{constructor}} {{toString}}",
    );
  });

  it("leaves malformed variables alone", () => {
    expect(fillTemplate("{{user.name}} {{ok}}", { ok: "yes" })).toBe(
      "{{user.name}} yes",
    );
  });
});

describe("fillTemplateParts", () => {
  it("says how each variable was filled", () => {
    expect(
      fillTemplateParts("{{a}} {{b:two}} {{c}}", { a: "one" }).filter(
        (part) => part.kind !== "text",
      ),
    ).toEqual([
      { kind: "value", name: "a", text: "one" },
      { kind: "default", name: "b", text: "two" },
      { kind: "blank", name: "c", text: "{{c}}" },
    ]);
  });
});
