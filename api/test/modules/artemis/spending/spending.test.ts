import { resolve } from 'node:path';
import type { ModelPrice } from '@ismou-workspace/artemis-contracts';
import { createSilentLogger, IN_MEMORY_DATABASE } from '@ismou-workspace/server-kit';
import { describe, expect, it, vi } from 'vitest';
import { openCoreDatabase } from '../../../../src/database/core-database';
import { unitCostMicros } from '../../../../src/modules/artemis/spending/prices';
import { createSpendingService } from '../../../../src/modules/artemis/spending/spending.service';
import { createUsageRepository } from '../../../../src/modules/artemis/spending/usage.repository';

const PRICE: ModelPrice = {
  currency: 'EUR',
  input: 1,
  output: 10,
  cachedInput: 0.5,
  asOf: '2026-12-01',
};

function setup({ regional = false, price = PRICE as ModelPrice | null } = {}) {
  const { database } = openCoreDatabase({
    databasePath: IN_MEMORY_DATABASE,
    migrationsFolder: resolve(import.meta.dirname, '../../../../drizzle'),
  });
  let now = new Date(2026, 11, 15);
  const onLimit = vi.fn();
  const spending = createSpendingService({
    usage: createUsageRepository(database),
    priceOf: async () => ({ price, regional }),
    onLimit,
    logger: createSilentLogger(),
    now: () => now,
  });
  const answer = async (account = 'ada') => {
    spending.as(account, () =>
      spending.record({
        service: 'mistral',
        model: 'mistral:large',
        purpose: 'answer',
        inputTokens: 1_000_000,
        cachedInputTokens: 1_000_000,
        outputTokens: 1_000_000,
      }),
    );
    await spending.settled();
  };
  return {
    spending,
    answer,
    onLimit,
    at: (date: Date) => {
      now = date;
    },
  };
}

describe('what Artemis spends', () => {
  it('prices each account’s tokens, ten per cent more in a region', async () => {
    const plain = setup();
    await plain.answer();
    await plain.answer('grace');
    expect(plain.spending.month()).toMatchObject({
      costMicros: 23_000_000,
      byAccount: [{ cost: 11_500_000 }, { cost: 11_500_000 }],
    });
    const regional = setup({ regional: true });
    await regional.answer();
    expect(regional.spending.month().costMicros).toBe(12_650_000);
  });

  it('prices a search by its unit in euros, and no unknown one', () => {
    expect(unitCostMicros('brave', 'search')).toBe(4_683);
    expect(unitCostMicros('mistral', 'search')).toBeNull();
  });

  it('counts nothing for an unknown price, and says whose', async () => {
    const { spending, answer } = setup({ price: null });
    await answer();
    expect(spending.month()).toMatchObject({ costMicros: 0, unpriced: ['mistral'] });
  });

  it('records nothing that was made for nobody', async () => {
    const { spending } = setup();
    spending.record({ service: 'brave', purpose: 'search' });
    await spending.settled();
    expect(spending.month().costMicros).toBe(0);
  });

  it('reaches the limit, until the month ends', async () => {
    const { spending, answer, onLimit, at } = setup();
    spending.setLimitCents(1_000);
    expect(spending.limitReached()).toBe(false);
    at(new Date(2026, 11, 31, 23, 59));
    await answer();
    expect(spending.limitReached()).toBe(true);
    expect(onLimit).toHaveBeenCalledOnce();
    at(new Date(2027, 0, 1, 0, 1));
    expect(spending.limitReached()).toBe(false);
  });
});
