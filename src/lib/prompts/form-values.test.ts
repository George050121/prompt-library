import { describe, expect, it } from "vitest";

import {
  changesContent,
  emptyFormValues,
  estimateTokens,
  folderOptions,
  hasChanges,
  type PromptFormValues,
  toCreateInput,
  toUpdateInput,
} from "./form-values";

const saved: PromptFormValues = {
  title: "Summarize meeting notes",
  body: "Summarize these notes:\n{{notes}}",
  description: "",
  folderId: "f1",
  categoryId: "",
  tagIds: ["t1", "t2"],
  note: "",
};

describe("toCreateInput", () => {
  it("turns empty selects into null and passes the rest through", () => {
    expect(
      toCreateInput({ ...emptyFormValues, title: "A", body: "B" }),
    ).toEqual({
      title: "A",
      body: "B",
      description: "",
      folderId: null,
      categoryId: null,
      tagIds: [],
      note: "",
    });
  });
});

describe("toUpdateInput", () => {
  it("is empty when nothing changed", () => {
    expect(toUpdateInput(saved, saved)).toEqual({});
    expect(hasChanges(saved, saved)).toBe(false);
  });

  it("includes only the fields that changed", () => {
    expect(
      toUpdateInput(saved, { ...saved, folderId: "", categoryId: "c1" }),
    ).toEqual({ folderId: null, categoryId: "c1" });
  });

  it("ignores the order of tags", () => {
    expect(toUpdateInput(saved, { ...saved, tagIds: ["t2", "t1"] })).toEqual(
      {},
    );
    expect(toUpdateInput(saved, { ...saved, tagIds: ["t2"] })).toEqual({
      tagIds: ["t2"],
    });
  });

  it("sends the note only with a new version", () => {
    const withNote = { ...saved, note: "Shorter", categoryId: "c1" };
    expect(toUpdateInput(saved, withNote)).toEqual({ categoryId: "c1" });
    expect(changesContent(saved, withNote)).toBe(false);

    const newBody = { ...withNote, body: "Summarize:\n{{notes}}" };
    expect(toUpdateInput(saved, newBody)).toEqual({
      body: "Summarize:\n{{notes}}",
      categoryId: "c1",
      note: "Shorter",
    });
    expect(changesContent(saved, newBody)).toBe(true);
  });

  it("doesn't count a note on its own as a change", () => {
    expect(hasChanges(saved, { ...saved, note: "Nothing yet" })).toBe(false);
  });
});

describe("estimateTokens", () => {
  it("counts about four characters per token", () => {
    expect(estimateTokens("")).toBe(0);
    expect(estimateTokens("   ")).toBe(0);
    expect(estimateTokens("Hi")).toBe(1);
    expect(estimateTokens("x".repeat(400))).toBe(100);
  });
});

describe("folderOptions", () => {
  const folder = (
    id: string,
    name: string,
    parentId: string | null = null,
    sortOrder = 0,
  ) => ({ id, name, parentId, sortOrder });

  it("lists folders in tree order with their full paths", () => {
    expect(
      folderOptions([
        folder("emails", "Emails", "work"),
        folder("personal", "Personal", null, 1),
        folder("work", "Work", null, 0),
        folder("meetings", "Meetings", "work"),
        folder("weekly", "Weekly", "meetings"),
      ]),
    ).toEqual([
      { id: "work", path: "Work" },
      { id: "emails", path: "Work / Emails" },
      { id: "meetings", path: "Work / Meetings" },
      { id: "weekly", path: "Work / Meetings / Weekly" },
      { id: "personal", path: "Personal" },
    ]);
  });

  it("puts a folder whose parent is missing at the top level", () => {
    expect(folderOptions([folder("orphan", "Orphan", "gone")])).toEqual([
      { id: "orphan", path: "Orphan" },
    ]);
  });
});
