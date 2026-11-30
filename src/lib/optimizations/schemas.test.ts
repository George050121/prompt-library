import { describe, expect, it } from "vitest";

import { OPTIMIZE_GOAL_MAX, optimizeInputSchema, versionNote } from "./schemas";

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

  it("takes the run it tries again", () => {
    expect(optimizeInputSchema.parse({ replaces: " r1 " })).toEqual({
      goal: undefined,
      replaces: "r1",
    });
    expect(optimizeInputSchema.safeParse({ replaces: "" }).success).toBe(false);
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

describe("versionNote", () => {
  it("uses the summary, shortened to fit a version's note", () => {
    expect(versionNote(" Made it shorter. ")).toBe("Made it shorter.");
    const long = versionNote("x".repeat(400));
    expect(long).toHaveLength(300);
    expect(long.endsWith("…")).toBe(true);
  });
});
