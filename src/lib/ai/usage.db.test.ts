import { randomUUID } from "node:crypto";

import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { prisma } from "@/lib/db";

import { dailyUsage, limitMessage, meterFor, usageSummary } from "./usage";

// Runs against the test database.

const HOUR = 60 * 60 * 1000;
const now = new Date("2026-11-30T12:00:00Z");
const hoursAgo = (hours: number) => new Date(now.getTime() - hours * HOUR);

let userId: string;

beforeAll(async () => {
  const user = await prisma.user.create({
    data: { name: "Uma", email: `uma-${randomUUID()}@example.test` },
  });
  userId = user.id;
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await prisma.aiCall.deleteMany({ where: { userId } });
});

afterAll(async () => {
  await prisma.user.delete({ where: { id: userId } });
  await prisma.$disconnect();
});

/** A recorded call, made `hours` before now. */
function call(
  hours: number,
  data: Partial<{
    feature: string;
    model: string;
    inputTokens: number;
    outputTokens: number;
    cacheWriteTokens: number;
    cacheReadTokens: number;
  }> = {},
) {
  return prisma.aiCall.create({
    data: {
      userId,
      feature: "test-run",
      model: "claude-opus-5-5",
      outcome: "ok",
      createdAt: hoursAgo(hours),
      ...data,
    },
  });
}

describe("dailyUsage", () => {
  it("counts the calls of the last 24 hours", async () => {
    await call(1);
    await call(23);
    await call(25);

    expect(await dailyUsage(userId, now, 5)).toEqual({
      used: 2,
      limit: 5,
      nextAt: null,
    });
  });

  it("says when the next call frees up at the limit", async () => {
    await call(21);
    await call(10);
    await call(2);

    // At 3 of 2 (two calls at once can go over), two must age out.
    expect(await dailyUsage(userId, now, 2)).toEqual({
      used: 3,
      limit: 2,
      nextAt: new Date(hoursAgo(10).getTime() + 24 * HOUR),
    });
  });
});

describe("meterFor", () => {
  it("allows calls under the limit, and says when more come at it", async () => {
    vi.stubEnv("AI_DAILY_LIMIT", "2");
    const meter = meterFor(userId, () => now);
    await call(21);
    expect(await meter.check()).toBeNull();

    await call(5);
    expect(await meter.check()).toBe(
      "You've reached the limit of 2 AI requests a day. You can make another in about 3 hours.",
    );
  });

  it("records a call with its tokens", async () => {
    await meterFor(userId).record({
      feature: "optimize@v1",
      model: "claude-opus-5-5",
      outcome: "refused",
      usage: {
        inputTokens: 10,
        outputTokens: 20,
        cacheWriteTokens: 30,
        cacheReadTokens: 40,
      },
    });

    expect(await prisma.aiCall.findMany({ where: { userId } })).toEqual([
      expect.objectContaining({
        feature: "optimize@v1",
        outcome: "refused",
        inputTokens: 10,
        outputTokens: 20,
        cacheWriteTokens: 30,
        cacheReadTokens: 40,
      }),
    ]);
  });
});

describe("limitMessage", () => {
  it("says how long until another request", () => {
    const at = (minutes: number) => ({
      used: 50,
      limit: 50,
      nextAt: new Date(now.getTime() + minutes * 60_000),
    });
    expect(limitMessage(at(0.5), now)).toBe(
      "You've reached the limit of 50 AI requests a day. You can make another in a minute.",
    );
    expect(limitMessage(at(20), now)).toMatch(/in about 20 minutes\.$/);
    expect(limitMessage(at(70), now)).toMatch(/in about an hour\.$/);
  });

  it("says the AI features are off at a limit of 0", () => {
    expect(limitMessage({ used: 0, limit: 0, nextAt: null }, now)).toBe(
      "The AI features are turned off on this server.",
    );
  });
});

describe("usageSummary", () => {
  it("adds up this month's calls and cost by feature", async () => {
    vi.stubEnv("AI_DAILY_LIMIT", "50");
    // $4 in, $20 out, $5 cache write, $0.20 cache read, per million tokens.
    await call(1, {
      feature: "optimize@v1",
      inputTokens: 1_000_000,
      outputTokens: 100_000,
      cacheWriteTokens: 200_000,
      cacheReadTokens: 500_000,
    });
    await call(30, { feature: "optimize@v2", outputTokens: 50_000 });
    await call(2, { feature: "test-run", inputTokens: 10, outputTokens: 20 });
    await call(3, { feature: "test-run", model: "some-other-model" });
    // Last month: left out.
    await call(24 * 31, { feature: "test-run", outputTokens: 1_000_000 });

    const summary = await usageSummary(userId, now);

    expect(summary.monthStart).toEqual(new Date("2026-11-01T00:00:00Z"));
    expect(summary.calls).toBe(4);
    expect(summary.unpriced).toBe(1);
    expect(summary.features).toEqual([
      {
        feature: "optimize",
        calls: 2,
        inputTokens: 1_000_000,
        outputTokens: 150_000,
        cachedTokens: 700_000,
        // 4 + 2 + 1 + 0.10, then 50,000 × $20 / million.
        cost: expect.closeTo(8.1, 6),
      },
      {
        feature: "test-run",
        calls: 2,
        inputTokens: 10,
        outputTokens: 20,
        cachedTokens: 0,
        cost: expect.closeTo(0.00044, 8),
      },
    ]);
    expect(summary.cost).toBeCloseTo(8.10044, 6);
    expect(summary.daily).toEqual({ used: 3, limit: 50, nextAt: null });
  });
});
