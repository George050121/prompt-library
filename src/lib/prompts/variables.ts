// Template variables: blanks in a prompt such as {{topic}}, filled in when the
// prompt is copied, and later before it's optimized or test-run. A variable
// can have a default after a colon: {{tone:friendly}}.
//
// Plain functions with no dependencies, so the server and the browser share them.

/** A variable in a prompt: its name and its default, if it has one. */
export type TemplateVariable = { name: string; defaultValue: string | null };

/** A prompt split into plain text and variables, for highlighting. */
export type TemplatePart =
  | { kind: "text"; text: string }
  // `text` is the variable as written, such as "{{tone: friendly}}".
  | ({ kind: "variable"; text: string } & TemplateVariable);

/** Values for a prompt's variables, by name. */
export type VariableValues = Readonly<Record<string, string>>;

/**
 * A filled-in prompt split into parts, for previews. A variable is filled with
 * its value, with its default, or not at all ("blank"), in which case its text
 * is the variable as written.
 */
export type FilledPart =
  | { kind: "text"; text: string }
  | { kind: "value" | "default" | "blank"; name: string; text: string };

export const VARIABLE_NAME_MAX = 50;

// Anything between double braces on one line, with no braces of its own.
const PLACEHOLDER = /\{\{([^{}\n]*)\}\}/g;

// A name starts with a letter or underscore, then has letters, digits, spaces,
// underscores or hyphens: {{topic}}, {{pain_point}}, {{target audience}}.
// Anything else, such as {{user.name}} or {{#each items}}, stays plain text, so
// another template language pasted into a prompt isn't mistaken for variables.
const NAME = /^[\p{L}_][\p{L}\p{N}_ -]*$/u;

function parsePlaceholder(inner: string): TemplateVariable | null {
  const colon = inner.indexOf(":");
  const name = (colon === -1 ? inner : inner.slice(0, colon))
    .trim()
    .replace(/\s+/g, " ");
  if (name.length > VARIABLE_NAME_MAX || !NAME.test(name)) return null;
  return {
    name,
    defaultValue: colon === -1 ? null : inner.slice(colon + 1).trim(),
  };
}

/** Splits a prompt into plain text and variables, in order. */
export function parseTemplate(text: string): TemplatePart[] {
  const parts: TemplatePart[] = [];
  let textStart = 0;
  for (const match of text.matchAll(PLACEHOLDER)) {
    const variable = parsePlaceholder(match[1] ?? "");
    // Not a variable: it stays in the text before the next one.
    if (!variable) continue;
    if (match.index > textStart) {
      parts.push({ kind: "text", text: text.slice(textStart, match.index) });
    }
    parts.push({ kind: "variable", text: match[0], ...variable });
    textStart = match.index + match[0].length;
  }
  if (textStart < text.length) {
    parts.push({ kind: "text", text: text.slice(textStart) });
  }
  return parts;
}

/**
 * The prompt's variables, each once, in the order they first appear. A
 * variable used more than once takes the first default it's given.
 */
export function findVariables(text: string): TemplateVariable[] {
  const byName = new Map<string, TemplateVariable>();
  for (const part of parseTemplate(text)) {
    if (part.kind !== "variable") continue;
    const seen = byName.get(part.name);
    if (!seen) {
      byName.set(part.name, {
        name: part.name,
        defaultValue: part.defaultValue,
      });
    } else if (seen.defaultValue === null) {
      seen.defaultValue = part.defaultValue;
    }
  }
  return [...byName.values()];
}

/** The value typed for a variable, or "" if there's none. */
export function valueFor(values: VariableValues, name: string): string {
  // hasOwn, so a variable called {{constructor}} doesn't find Object's.
  const value = Object.hasOwn(values, name) ? values[name] : undefined;
  return typeof value === "string" ? value : "";
}

/**
 * Fills in a prompt's variables, as parts for a preview. Every use of a
 * variable gets the same value. A variable with no value (or only spaces) gets
 * its default, and one with neither stays as written so it's easy to spot.
 */
export function fillTemplateParts(
  text: string,
  values: VariableValues,
): FilledPart[] {
  const defaults = new Map(
    findVariables(text).map((variable) => [
      variable.name,
      variable.defaultValue,
    ]),
  );
  return parseTemplate(text).map((part): FilledPart => {
    if (part.kind === "text") return part;
    const value = valueFor(values, part.name);
    if (value.trim()) return { kind: "value", name: part.name, text: value };
    const fallback = defaults.get(part.name);
    if (fallback != null) {
      return { kind: "default", name: part.name, text: fallback };
    }
    return { kind: "blank", name: part.name, text: part.text };
  });
}

/** Fills in a prompt's variables. See fillTemplateParts for the rules. */
export function fillTemplate(text: string, values: VariableValues): string {
  return fillTemplateParts(text, values)
    .map((part) => part.text)
    .join("");
}
