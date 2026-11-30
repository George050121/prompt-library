import { describe, expect, it } from "vitest";

import { filterCommands, PALETTE_COMMANDS } from "./commands";

const labels = (query: string) => filterCommands(query).map((c) => c.label);

describe("filterCommands", () => {
  it("lists every command when nothing is typed", () => {
    expect(filterCommands("  ")).toEqual(PALETTE_COMMANDS);
  });

  it("finds commands by the start of words in their name", () => {
    expect(labels("sett")).toEqual(["Settings"]);
    expect(labels("short")).toEqual(["Keyboard shortcuts"]);
    expect(labels("all pro")).toEqual(["All prompts"]);
  });

  it("finds commands by their other words, ignoring case", () => {
    expect(labels("BACKUP")).toEqual(["Export your library"]);
    expect(labels("deleted")).toEqual(["Trash"]);
  });

  it("needs every word typed to match", () => {
    expect(labels("new trash")).toEqual([]);
    expect(labels("xyz")).toEqual([]);
  });

  it("goes to a page or does something", () => {
    for (const command of PALETTE_COMMANDS) {
      expect(Boolean(command.href) !== Boolean(command.action)).toBe(true);
    }
  });
});
