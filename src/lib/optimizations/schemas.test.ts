import { describe, expect, it } from "vitest";

import { OPTIMIZE_GOAL_MAX, optimizeInputSchema } from "./schemas";

describe("optimizeInputSchema", () => {
  it("takes a goal, trimmed, or none", () => {
    expect(optimizeInputSchema.parse({ goal: "  shorter " })).toEqual({
      goal: "shorter",
    });
    expect(optimizeInputSchema.parse({ goal: "   " })).toEqual({
      goal: undefined,
    });
    expect(optimizeInputSchema.parse({})).toEqual({ goal: undefined });
  });

  it("turns down a goal that's too long", () => {
    const result = optimizeInputSchema.safeParse({
      goal: "x".repeat(OPTIMIZE_GOAL_MAX + 1),
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe(
      "Keep the goal under 300 characters.",
    );
  });
});
