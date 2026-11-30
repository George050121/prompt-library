import prices from "./prices.json";

// Cost estimates from list prices. The prices live in prices.json, in US
// dollars per million tokens, so they can change without touching code:
// "cacheWrite" is for writing a prompt to the 5-minute cache, "cacheRead" for
// reading one from it. A model that isn't listed has no estimate.

export type TokenCounts = {
  inputTokens: number;
  outputTokens: number;
  cacheWriteTokens: number;
  cacheReadTokens: number;
};

type Price = Record<"input" | "output" | "cacheWrite" | "cacheRead", number>;

const PRICES: Readonly<Record<string, Price>> = prices;

/** What the tokens cost at list price, in US dollars, or null if unknown. */
export function estimateCost(
  model: string,
  tokens: TokenCounts,
): number | null {
  const price = Object.hasOwn(PRICES, model) ? PRICES[model] : undefined;
  if (!price) return null;
  return (
    (tokens.inputTokens * price.input +
      tokens.outputTokens * price.output +
      tokens.cacheWriteTokens * price.cacheWrite +
      tokens.cacheReadTokens * price.cacheRead) /
    1_000_000
  );
}
