import { describe, expect, it } from "vitest";

import {
  excerpt,
  formatCost,
  formatRelativeTime,
  joinNames,
  modelName,
  pluralize,
} from "./format";

const now = new Date("2026-11-22T12:00:00Z");
const ago = (seconds: number) => new Date(now.getTime() - seconds * 1000);
const MIN = 60;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

describe("formatRelativeTime", () => {
  it.each([
    [10, "just now"],
    [5 * MIN, "5 minutes ago"],
    [2 * HOUR, "2 hours ago"],
    [DAY, "yesterday"],
    [3 * DAY, "3 days ago"],
    [14 * DAY, "2 weeks ago"],
    [45 * DAY, "2 months ago"],
    [400 * DAY, "last year"],
  ])("%i seconds ago reads %s", (seconds, expected) => {
    expect(formatRelativeTime(ago(seconds), now)).toBe(expected);
  });
});

describe("excerpt", () => {
  it("returns short text unchanged, trimmed", () => {
    expect(excerpt("  Hello {{name}}\nSecond line  ")).toBe(
      "Hello {{name}}\nSecond line",
    );
  });

  it("collapses blank lines so the preview shows more text", () => {
    expect(excerpt("Plan my week.\n\n  \nMy goals: {{goals}}")).toBe(
      "Plan my week.\nMy goals: {{goals}}",
    );
  });

  it("cuts long text at a word boundary and adds an ellipsis", () => {
    const text = "word ".repeat(100);
    const result = excerpt(text, 50);
    expect(result.length).toBeLessThanOrEqual(51);
    expect(result.endsWith("word…")).toBe(true);
  });

  it("cuts mid-word when there's no space near the end", () => {
    expect(excerpt("x".repeat(100), 10)).toBe(`${"x".repeat(10)}…`);
  });
});

describe("pluralize", () => {
  it("picks the singular or plural form", () => {
    expect(pluralize(1, "prompt")).toBe("1 prompt");
    expect(pluralize(21, "prompt")).toBe("21 prompts");
    expect(pluralize(1200, "prompt")).toBe("1,200 prompts");
  });
});

describe("modelName", () => {
  it("names Claude models for people", () => {
    expect(modelName("claude-opus-5-5")).toBe("Claude Opus 5.5");
    expect(modelName("claude-sonnet-5")).toBe("Claude Sonnet 5");
    expect(modelName("claude-haiku-4-5-20251001")).toBe("Claude Haiku 4.5");
  });

  it("shows anything else as it is", () => {
    expect(modelName("my-model")).toBe("my-model");
  });
});

describe("formatCost", () => {
  it("shows dollars and cents, and a fraction of a cent as less", () => {
    expect(formatCost(0)).toBe("$0.00");
    expect(formatCost(0.004)).toBe("less than $0.01");
    expect(formatCost(0.84)).toBe("$0.84");
    expect(formatCost(1234.5)).toBe("$1,234.50");
  });
});

describe("joinNames", () => {
  it("joins names with commas and a last “and”", () => {
    expect(joinNames([])).toBe("");
    expect(joinNames(["Ada"])).toBe("Ada");
    expect(joinNames(["Ada", "Grace"])).toBe("Ada and Grace");
    expect(joinNames(["Ada", "Grace", "Linus"])).toBe("Ada, Grace and Linus");
  });
});
