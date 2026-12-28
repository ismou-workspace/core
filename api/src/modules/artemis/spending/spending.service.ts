import { AsyncLocalStorage } from 'node:async_hooks';
import { type ModelPrice, REGIONAL_PRICE_FACTOR } from '@ismou-workspace/artemis-contracts';
import type { Logger } from '@ismou-workspace/server-kit';
import { EUR_PER_USD, unitCostMicros } from './prices';
import type { UsagePurpose } from './usage.entity';
import type { UsageRepository } from './usage.repository';

/** How long usage is kept: thirteen months. */
const KEPT_MONTHS = 13;

/** Euro cents to euros × 10⁶. */
const MICROS_PER_CENT = 10_000;

export interface Use {
  service: string;
  purpose: UsagePurpose;
  /** A model's ref, when a model was used: its price counts its tokens. */
  model?: string | undefined;
  inputTokens?: number;
  cachedInputTokens?: number;
  outputTokens?: number;
  /** Pictures, searches, recordings. */
  units?: number;
}

export interface SpendingServiceOptions {
  usage: UsageRepository;
  /** A model's price, and whether its inference is kept to a region. */
  priceOf(ref: string): Promise<{ price: ModelPrice | null; regional: boolean }>;
  /** The month's limit was reached, or is no longer. */
  onLimit?(): void;
  logger: Logger;
  now?: () => Date;
}

/** The start of the calendar month, in the server's time zone. */
export const monthStart = (now: Date) => new Date(now.getFullYear(), now.getMonth(), 1);

/** What a model's tokens cost, in euros × 10⁶. */
function tokenCost(price: ModelPrice, regional: boolean, use: Use): number {
  const cached = use.cachedInputTokens ?? 0;
  // Per million tokens in the provider's currency is that currency × 10⁻⁶ per token.
  const spent =
    (use.inputTokens ?? 0) * price.input +
    cached * (price.cachedInput ?? price.input) +
    (use.outputTokens ?? 0) * price.output;
  const euros = price.currency === 'USD' ? spent * EUR_PER_USD : spent;
  return Math.round(euros * (regional ? REGIONAL_PRICE_FACTOR : 1));
}

/**
 * What Artemis spends: each request is recorded for the account it was made for (`as`), priced
 * when a price is known, and counted against the month's limit.
 */
export function createSpendingService({
  usage,
  priceOf,
  onLimit,
  logger,
  now = () => new Date(),
}: SpendingServiceOptions) {
  const account = new AsyncLocalStorage<string>();
  const pending = new Set<Promise<void>>();
  let reached: boolean | undefined;

  function limitReached(): boolean {
    const limit = usage.limitCents();
    const over = limit !== null && usage.costSince(monthStart(now())) >= limit * MICROS_PER_CENT;
    if (reached !== undefined && over !== reached) {
      reached = over;
      onLimit?.();
    }
    reached = over;
    return over;
  }

  async function write(accountId: string, use: Use): Promise<void> {
    let costMicros: number | null;
    if (use.model) {
      const { price, regional } = await priceOf(use.model);
      costMicros = price && tokenCost(price, regional, use);
    } else {
      const unit = unitCostMicros(use.service, use.purpose);
      costMicros = unit === null ? null : unit * (use.units ?? 1);
    }
    usage.record({ ...use, accountId, createdAt: now(), costMicros });
    limitReached();
  }

  return {
    /** Runs `run`, whatever it uses counted for the account. */
    as: <T>(accountId: string, run: () => T): T => account.run(accountId, run),

    record(use: Use): void {
      const accountId = account.getStore();
      if (!accountId) return;
      const written = write(accountId, use).catch((error: unknown) =>
        logger.error({ err: error }, 'A use could not be recorded.'),
      );
      pending.add(written);
      void written.finally(() => pending.delete(written));
    },

    /** Once everything used so far is recorded. */
    async settled(): Promise<void> {
      await Promise.all(pending);
    },

    limitReached,

    limitCents: usage.limitCents,

    setLimitCents(cents: number | null): void {
      usage.setLimitCents(cents);
      limitReached();
    },

    /** This month's estimate: in all, by account, and what has no price. */
    month() {
      const since = monthStart(now());
      return {
        costMicros: usage.costSince(since),
        byAccount: usage.costByAccount(since),
        unpriced: usage.unpricedSince(since),
      };
    },

    forget: usage.deleteByAccount,

    sweep(): void {
      const month = monthStart(now());
      month.setMonth(month.getMonth() - KEPT_MONTHS + 1);
      usage.deleteBefore(month);
      // A new month lifts the limit without anything being used.
      limitReached();
    },
  };
}

export type SpendingService = ReturnType<typeof createSpendingService>;
export type Meter = Pick<SpendingService, 'record'>;
