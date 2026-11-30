import "server-only";

import { prisma } from "@/lib/db";

import type { ClaudeMeter } from "./claude";
import { readDailyLimit } from "./config";
import { estimateCost } from "./prices";

// The daily limit and the record of every call to Claude, per user. The limit
// counts calls in the last 24 hours, so it frees up gradually rather than all
// at once at midnight.

const DAY_MS = 24 * 60 * 60 * 1000;

/** A user's calls in the last 24 hours, against the limit. */
export type DailyUsage = {
  used: number;
  limit: number;
  /** When the next call frees up, if the user is at the limit. */
  nextAt: Date | null;
};

/**
 * Counts and records a user's calls to Claude: each feature they trigger
 * passes this with its request. `now` is for tests.
 */
export function meterFor(
  userId: string,
  now: () => Date = () => new Date(),
): ClaudeMeter {
  return {
    async check() {
      const daily = await dailyUsage(userId, now());
      return daily.used < daily.limit ? null : limitMessage(daily, now());
    },
    async record({ feature, model, outcome, usage }) {
      await prisma.aiCall.create({
        data: { userId, feature, model, outcome, ...usage },
      });
    },
  };
}

/** How many calls the user made in the 24 hours before `now`, of the limit. */
export async function dailyUsage(
  userId: string,
  now: Date,
  limit = readDailyLimit(),
): Promise<DailyUsage> {
  const where = {
    userId,
    createdAt: { gt: new Date(now.getTime() - DAY_MS) },
  };
  const used = await prisma.aiCall.count({ where });
  if (used < limit || used === 0) return { used, limit, nextAt: null };
  // The count drops below the limit once this call is a day old.
  const freeing = await prisma.aiCall.findFirst({
    where,
    orderBy: { createdAt: "asc" },
    skip: used - limit,
    select: { createdAt: true },
  });
  return {
    used,
    limit,
    nextAt: freeing ? new Date(freeing.createdAt.getTime() + DAY_MS) : null,
  };
}

/** What the UI says at the limit: how many, and when more become available. */
export function limitMessage({ limit, nextAt }: DailyUsage, now: Date): string {
  if (limit === 0) return "The AI features are turned off on this server.";
  const requests = limit === 1 ? "1 AI request" : `${limit} AI requests`;
  if (!nextAt) return `You've reached the limit of ${requests} a day.`;
  return `You've reached the limit of ${requests} a day. You can make another in ${waitFor(nextAt.getTime() - now.getTime())}.`;
}

/** "about 3 hours", "about 20 minutes", "a minute". */
function waitFor(ms: number): string {
  const minutes = Math.max(1, Math.ceil(ms / 60_000));
  if (minutes === 1) return "a minute";
  if (minutes < 60) return `about ${minutes} minutes`;
  const hours = Math.round(minutes / 60);
  return hours === 1 ? "about an hour" : `about ${hours} hours`;
}

/** Calls and their estimated cost, for one feature. */
export type FeatureUsage = {
  /** "optimize" or "test-run". */
  feature: string;
  calls: number;
  inputTokens: number;
  outputTokens: number;
  /** Prompt tokens written to or read from the cache. */
  cachedTokens: number;
  /** In US dollars, from list prices, leaving out unpriced models. */
  cost: number;
};

export type UsageSummary = {
  /** The first moment of this month, in UTC. */
  monthStart: Date;
  calls: number;
  cost: number;
  /** Calls on models with no price, left out of the cost. */
  unpriced: number;
  /** Busiest first, then by name. */
  features: FeatureUsage[];
  daily: DailyUsage;
};

/** The user's calls and estimated cost this month (UTC), and today's limit. */
export async function usageSummary(
  userId: string,
  now: Date = new Date(),
): Promise<UsageSummary> {
  const monthStart = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1),
  );
  const [groups, daily] = await Promise.all([
    prisma.aiCall.groupBy({
      by: ["feature", "model"],
      where: { userId, createdAt: { gte: monthStart } },
      _count: { _all: true },
      _sum: {
        inputTokens: true,
        outputTokens: true,
        cacheWriteTokens: true,
        cacheReadTokens: true,
      },
    }),
    dailyUsage(userId, now),
  ]);

  const byFeature = new Map<string, FeatureUsage>();
  let unpriced = 0;
  for (const group of groups) {
    const tokens = {
      inputTokens: group._sum.inputTokens ?? 0,
      outputTokens: group._sum.outputTokens ?? 0,
      cacheWriteTokens: group._sum.cacheWriteTokens ?? 0,
      cacheReadTokens: group._sum.cacheReadTokens ?? 0,
    };
    const cost = estimateCost(group.model, tokens);
    if (cost === null) unpriced += group._count._all;
    // "optimize@v1" and "optimize@v2" are both optimizing.
    const feature = group.feature.split("@")[0]!;
    const total = byFeature.get(feature) ?? {
      feature,
      calls: 0,
      inputTokens: 0,
      outputTokens: 0,
      cachedTokens: 0,
      cost: 0,
    };
    total.calls += group._count._all;
    total.inputTokens += tokens.inputTokens;
    total.outputTokens += tokens.outputTokens;
    total.cachedTokens += tokens.cacheWriteTokens + tokens.cacheReadTokens;
    total.cost += cost ?? 0;
    byFeature.set(feature, total);
  }
  const features = [...byFeature.values()].sort(
    (a, b) => b.calls - a.calls || a.feature.localeCompare(b.feature),
  );
  return {
    monthStart,
    calls: features.reduce((sum, feature) => sum + feature.calls, 0),
    cost: features.reduce((sum, feature) => sum + feature.cost, 0),
    unpriced,
    features,
    daily,
  };
}
