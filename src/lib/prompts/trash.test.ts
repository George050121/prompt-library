import { describe, expect, it } from "vitest";

import { daysUntilPurge, purgeDate, TRASH_DAYS, trashCutoff } from "./trash";

const DAY = 24 * 60 * 60 * 1000;
const now = new Date("2026-11-23T12:00:00Z");

describe("trash timing", () => {
  it("keeps prompts for 30 days", () => {
    expect(TRASH_DAYS).toBe(30);
    expect(trashCutoff(now)).toEqual(new Date("2026-10-24T12:00:00Z"));
    expect(purgeDate(new Date("2026-11-01T08:00:00Z"))).toEqual(
      new Date("2026-12-01T08:00:00Z"),
    );
  });

  it("counts whole days left, rounding up, and never below one", () => {
    expect(daysUntilPurge(now, now)).toBe(30);
    expect(daysUntilPurge(new Date(now.getTime() - 3.5 * DAY), now)).toBe(27);
    expect(daysUntilPurge(new Date(now.getTime() - 29.9 * DAY), now)).toBe(1);
    expect(daysUntilPurge(new Date(now.getTime() - 31 * DAY), now)).toBe(1);
  });
});
