import { randomUUID } from 'node:crypto';
import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const USAGE_PURPOSES = [
  'answer',
  'title',
  'summary',
  'reasoning',
  'image',
  'dictation',
  'search',
] as const;

export type UsagePurpose = (typeof USAGE_PURPOSES)[number];

/** What each request to an outside service used, and what it cost. */
export const usage = sqliteTable(
  'artemis_usage',
  {
    id: text()
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    accountId: text().notNull(),
    createdAt: integer({ mode: 'timestamp_ms' }).notNull(),
    service: text().notNull(),
    model: text(),
    purpose: text({ enum: USAGE_PURPOSES }).notNull(),
    inputTokens: integer().notNull().default(0),
    cachedInputTokens: integer().notNull().default(0),
    outputTokens: integer().notNull().default(0),
    /** What isn't counted in tokens: pictures, seconds of audio, searches. */
    units: integer().notNull().default(0),
    /** Euros × 10⁶; `null` when no price is known. */
    costMicros: integer(),
  },
  (table) => [
    index('artemis_usage_created_index').on(table.createdAt),
    index('artemis_usage_account_index').on(table.accountId, table.createdAt),
  ],
);

/** The one row of what Artemis may spend a month. */
export const spending = sqliteTable('artemis_spending', {
  id: integer().primaryKey(),
  /** `null`: no limit. */
  monthlyLimitCents: integer(),
});
