import { describe, expect, it } from "vitest";

import { canRetry } from "./errors";
import { estimateCost } from "./prices";

describe("estimateCost", () => {
  it("prices each kind of token from the price list", () => {
    expect(
      estimateCost("claude-opus-5-5", {
        inputTokens: 1_000_000,
        outputTokens: 1_000_000,
        cacheWriteTokens: 1_000_000,
        cacheReadTokens: 1_000_000,
      }),
    ).toBeCloseTo(4 + 20 + 5 + 0.2, 10);
  });

  it("has no estimate for a model without a price", () => {
    const none = {
      inputTokens: 1,
      outputTokens: 1,
      cacheWriteTokens: 0,
      cacheReadTokens: 0,
    };
    expect(estimateCost("unknown-model", none)).toBeNull();
    expect(estimateCost("constructor", none)).toBeNull();
  });
});

describe("canRetry", () => {
  it("is for failures that trying again could fix", () => {
    expect(canRetry("rate_limited")).toBe(true);
    expect(canRetry("unavailable")).toBe(true);
    expect(canRetry("failed")).toBe(true);
    for (const kind of [
      "refused",
      "too_long",
      "cut_off",
      "not_set_up",
      "limited",
    ] as const) {
      expect(canRetry(kind)).toBe(false);
    }
  });
});
