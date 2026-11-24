import { describe, expect, it } from "vitest";

import {
  changesContent,
  emptyFormValues,
  estimateTokens,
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
  newTags: [],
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
      newTags: [],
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

  it("sends new tags along with the whole list of tags", () => {
    const withNew = { ...saved, newTags: ["fresh"] };
    expect(toUpdateInput(saved, withNew)).toEqual({
      tagIds: ["t1", "t2"],
      newTags: ["fresh"],
    });
    expect(hasChanges(saved, withNew)).toBe(true);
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
