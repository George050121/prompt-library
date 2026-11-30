import { describe, expect, it } from "vitest";

import { TEST_RUN_VALUE_MAX, testRunInputSchema } from "./schemas";

describe("testRunInputSchema", () => {
  it("runs the current version with no values by default", () => {
    expect(testRunInputSchema.parse({})).toEqual({
      source: "current",
      values: {},
    });
  });

  it("needs the optimization to run either side of it", () => {
    expect(testRunInputSchema.safeParse({ source: "optimized" }).success).toBe(
      false,
    );
    expect(
      testRunInputSchema.parse({
        source: "original",
        runId: "r1",
        values: { name: "Ada" },
      }),
    ).toEqual({ source: "original", runId: "r1", values: { name: "Ada" } });
  });

  it("turns down values that are too long", () => {
    expect(
      testRunInputSchema.safeParse({
        values: { name: "x".repeat(TEST_RUN_VALUE_MAX + 1) },
      }).success,
    ).toBe(false);
  });
});
