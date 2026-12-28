/*
 * The prices of what isn't a model, and the rate turning dollars into euros. Model prices come
 * from each provider's list. An estimate, dated: the total is said to be one.
 */

export const AS_OF = '2026-12-28';

/** Euros for one US dollar: the ECB's reference rate of 1.0677 dollars per euro on 2026-12-28, inverted. */
export const EUR_PER_USD = 0.9366;

/**
 * US dollars for one unit, by service and purpose; `undefined`: no price is known. Checked
 * 2026-12-28: Brave Search API ($5 per 1,000 requests) and Exa search, type `auto` (the default,
 * $7 per 1,000 requests), on each provider's pricing page. `openai image` is not confirmed: the
 * per-image price depends on size and quality ($0.034–$0.21 for GPT Image 2.6).
 */
const UNIT_USD: Readonly<Record<string, number>> = {
  'brave search': 0.005,
  'exa search': 0.007,
  'openai image': 0.04,
};

/** What one unit costs, in euros × 10⁶; `null` when no price is known. */
export function unitCostMicros(service: string, purpose: string): number | null {
  const usd = UNIT_USD[`${service} ${purpose}`];
  return usd === undefined ? null : Math.round(usd * EUR_PER_USD * 1_000_000);
}
