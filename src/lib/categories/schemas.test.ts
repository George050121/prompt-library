import { describe, expect, it } from "vitest";

import {
  CATEGORY_LIMITS,
  createCategorySchema,
  updateCategorySchema,
} from "./schemas";

describe("createCategorySchema", () => {
  it("cleans up the name and leaves the color optional", () => {
    expect(createCategorySchema.parse({ name: "  Data \n analysis " })).toEqual(
      { name: "Data analysis" },
    );
    expect(createCategorySchema.parse({ name: "Data", color: "teal" })).toEqual(
      { name: "Data", color: "teal" },
    );
  });

  it("needs a name within the limit and a known color", () => {
    const issue = (input: unknown) =>
      createCategorySchema.safeParse(input).error?.issues[0]?.message;
    expect(issue({ name: "  " })).toBe("Give the category a name.");
    expect(issue({ name: "x".repeat(CATEGORY_LIMITS.name + 1) })).toBe(
      `Category names can be up to ${CATEGORY_LIMITS.name} characters.`,
    );
    expect(issue({ name: "Data", color: "plaid" })).toBe(
      "Pick one of the colors.",
    );
  });
});

describe("updateCategorySchema", () => {
  it("takes a new name, a new color or both, but not nothing", () => {
    expect(updateCategorySchema.parse({ name: "Docs" })).toEqual({
      name: "Docs",
    });
    expect(updateCategorySchema.parse({ color: "red" })).toEqual({
      color: "red",
    });
    expect(updateCategorySchema.safeParse({}).success).toBe(false);
  });
});
