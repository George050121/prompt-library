import { describe, expect, it } from "vitest";

import {
  isLibraryPath,
  libraryPath,
  newPromptPath,
  trashPath,
  unfiledPath,
  workspaceIdFrom,
} from "./paths";

describe("library paths", () => {
  it("puts the user's own library at the top level", () => {
    expect(libraryPath(null)).toBe("/");
    expect(trashPath(null)).toBe("/trash");
    expect(unfiledPath(null)).toBe("/unfiled");
    expect(newPromptPath(null)).toBe("/prompts/new");
  });

  it("puts a workspace's under its page", () => {
    expect(libraryPath("w1")).toBe("/workspaces/w1");
    expect(trashPath("w1")).toBe("/workspaces/w1/trash");
    expect(unfiledPath("w1")).toBe("/workspaces/w1?folder=none");
    expect(newPromptPath("w1")).toBe("/prompts/new?workspace=w1");
  });

  it("finds the workspace in a path", () => {
    expect(workspaceIdFrom("/workspaces/w1")).toBe("w1");
    expect(workspaceIdFrom("/workspaces/w1/members")).toBe("w1");
    expect(workspaceIdFrom("/folders/f1")).toBeNull();
    expect(workspaceIdFrom(null)).toBeNull();
  });

  it("knows which pages are a list of prompts with a search", () => {
    expect(isLibraryPath("/")).toBe(true);
    expect(isLibraryPath("/workspaces/w1")).toBe(true);
    expect(isLibraryPath("/workspaces/w1/trash")).toBe(false);
    expect(isLibraryPath("/folders/f1")).toBe(false);
    expect(isLibraryPath("/favorites")).toBe(false);
  });
});
