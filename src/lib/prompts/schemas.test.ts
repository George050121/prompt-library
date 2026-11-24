import { describe, expect, it } from "vitest";
import type { z } from "zod";

import {
  createPromptSchema,
  fieldErrorsFrom,
  listPromptsSchema,
  movePromptsSchema,
  PROMPT_LIMITS,
  updatePromptSchema,
} from "./schemas";

function errorsFor(input: unknown, schema: z.ZodType = createPromptSchema) {
  const result = schema.safeParse(input);
  if (result.success) throw new Error("expected validation to fail");
  return fieldErrorsFrom(result.error);
}

describe("createPromptSchema", () => {
  it("accepts a minimal prompt and cleans up the input", () => {
    const result = createPromptSchema.parse({
      title: "  Follow-up email  ",
      body: "Write a follow-up to {{name}}.\n",
      description: "   ",
      tagIds: ["a", "b", "a"],
    });

    expect(result.title).toBe("Follow-up email");
    // The body keeps its whitespace; it's part of the prompt.
    expect(result.body).toBe("Write a follow-up to {{name}}.\n");
    expect(result.description).toBeNull();
    expect(result.tagIds).toEqual(["a", "b"]);
  });

  it("returns field-level errors a form can show", () => {
    const errors = errorsFor({ title: "", body: "   " });

    expect(errors.title).toEqual(["Give the prompt a title."]);
    expect(errors.body).toEqual(["The prompt can't be empty."]);
  });

  it("reports missing required fields", () => {
    const errors = errorsFor({});

    expect(errors.title).toBeDefined();
    expect(errors.body).toBeDefined();
  });

  it("enforces length limits", () => {
    const errors = errorsFor({
      title: "x".repeat(PROMPT_LIMITS.title + 1),
      body: "x".repeat(PROMPT_LIMITS.body + 1),
      description: "x".repeat(PROMPT_LIMITS.description + 1),
      note: "x".repeat(PROMPT_LIMITS.note + 1),
    });

    expect(errors.title).toEqual(["Keep the title under 200 characters."]);
    expect(errors.body).toEqual([
      "The prompt must be 50,000 characters or fewer.",
    ]);
    expect(errors.description).toEqual([
      "The description must be 1,000 characters or fewer.",
    ]);
    expect(errors.note).toEqual(["The note must be 300 characters or fewer."]);
  });

  it("limits the number of tags", () => {
    const tagIds = Array.from(
      { length: PROMPT_LIMITS.tags + 1 },
      (_, i) => `tag-${i}`,
    );
    expect(errorsFor({ title: "t", body: "b", tagIds }).tagIds).toEqual([
      "Use at most 20 tags.",
    ]);
  });
});

describe("new tags", () => {
  it("cleans up new tag names and counts them toward the tag limit", () => {
    expect(
      createPromptSchema.parse({
        title: "A",
        body: "B",
        newTags: ["#Quick Win", "quick win"],
      }).newTags,
    ).toEqual(["quick-win"]);

    const ids = Array.from({ length: PROMPT_LIMITS.tags }, (_, i) => `t${i}`);
    expect(
      errorsFor({ title: "A", body: "B", tagIds: ids, newTags: ["one-more"] }),
    ).toEqual({ tagIds: [`Use at most ${PROMPT_LIMITS.tags} tags.`] });
  });
});

describe("updatePromptSchema", () => {
  it("accepts a partial update", () => {
    expect(updatePromptSchema.parse({ folderId: null })).toEqual({
      folderId: null,
    });
    expect(updatePromptSchema.parse({ isFavorite: true })).toEqual({
      isFavorite: true,
    });
  });

  it("still validates the fields that are sent", () => {
    expect(errorsFor({ title: "" }, updatePromptSchema).title).toEqual([
      "Give the prompt a title.",
    ]);
  });
});

describe("listPromptsSchema", () => {
  it("fills in defaults", () => {
    expect(listPromptsSchema.parse({})).toEqual({
      page: 1,
      pageSize: 24,
      sort: "updated",
      tagMatch: "any",
    });
  });

  it("takes prompts with no category, and tags to match all of", () => {
    expect(
      listPromptsSchema.parse({
        categoryId: null,
        tagIds: ["t1"],
        tagMatch: "all",
      }),
    ).toMatchObject({ categoryId: null, tagIds: ["t1"], tagMatch: "all" });
    expect(listPromptsSchema.safeParse({ tagMatch: "most" }).success).toBe(
      false,
    );
  });

  it("coerces numbers from URL search params", () => {
    expect(
      listPromptsSchema.parse({ page: "3", pageSize: "10" }),
    ).toMatchObject({
      page: 3,
      pageSize: 10,
    });
  });

  it("rejects unknown sorts and oversized pages", () => {
    expect(listPromptsSchema.safeParse({ sort: "random" }).success).toBe(false);
    expect(listPromptsSchema.safeParse({ pageSize: 1000 }).success).toBe(false);
  });
});

describe("movePromptsSchema", () => {
  it("takes 1 to 100 prompt IDs, without repeats, and a folder or null", () => {
    expect(
      movePromptsSchema.parse({ ids: ["a", "b", "a"], folderId: null }),
    ).toEqual({ ids: ["a", "b"], folderId: null });
    expect(
      movePromptsSchema.safeParse({ ids: [], folderId: "f" }).success,
    ).toBe(false);
    const tooMany = Array.from({ length: 101 }, (_, index) => `p${index}`);
    expect(
      movePromptsSchema.safeParse({ ids: tooMany, folderId: "f" }).success,
    ).toBe(false);
    expect(movePromptsSchema.safeParse({ ids: ["a"] }).success).toBe(false);
  });
});
