import { describe, expect, it } from "vitest";

import {
  createFolderSchema,
  deleteFolderSchema,
  FOLDER_LIMITS,
  moveFolderSchema,
  renameFolderSchema,
} from "./schemas";

describe("folder names", () => {
  it("trims the name and collapses runs of spaces and line breaks", () => {
    expect(
      renameFolderSchema.parse({ name: "  Client \n  emails\t" }).name,
    ).toBe("Client emails");
  });

  it("needs a name", () => {
    const result = renameFolderSchema.safeParse({ name: "   " });
    expect(result.error?.issues[0]?.message).toBe("Give the folder a name.");
  });

  it("allows names up to the limit", () => {
    const name = "x".repeat(FOLDER_LIMITS.name);
    expect(renameFolderSchema.safeParse({ name }).success).toBe(true);
    expect(renameFolderSchema.safeParse({ name: `${name}x` }).success).toBe(
      false,
    );
  });
});

describe("createFolderSchema", () => {
  it("creates at the top level unless a parent is given", () => {
    expect(createFolderSchema.parse({ name: "Work" })).toEqual({
      name: "Work",
    });
    expect(
      createFolderSchema.parse({ name: "Emails", parentId: "work" }),
    ).toEqual({ name: "Emails", parentId: "work" });
  });
});

describe("moveFolderSchema", () => {
  it("needs a parent, which can be null for the top level", () => {
    expect(moveFolderSchema.safeParse({}).success).toBe(false);
    expect(moveFolderSchema.parse({ parentId: null })).toEqual({
      parentId: null,
    });
  });

  it("only takes a whole, non-negative position", () => {
    expect(moveFolderSchema.parse({ parentId: "a", position: 0 })).toEqual({
      parentId: "a",
      position: 0,
    });
    expect(
      moveFolderSchema.safeParse({ parentId: "a", position: -1 }).success,
    ).toBe(false);
    expect(
      moveFolderSchema.safeParse({ parentId: "a", position: 1.5 }).success,
    ).toBe(false);
  });
});

describe("deleteFolderSchema", () => {
  it("moves the contents to the parent by default", () => {
    expect(deleteFolderSchema.parse({})).toEqual({ contents: "move" });
    expect(deleteFolderSchema.parse({ contents: "trash" })).toEqual({
      contents: "trash",
    });
    expect(deleteFolderSchema.safeParse({ contents: "keep" }).success).toBe(
      false,
    );
  });
});
