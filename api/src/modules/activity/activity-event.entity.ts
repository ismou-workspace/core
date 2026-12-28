import { randomUUID } from 'node:crypto';
import type { ActivityDetails, ActivityLevel } from '@ismou-workspace/contracts';
import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/**
 * The activity log. `accountId` and `appId` are deliberately NOT foreign keys: the history of a
 * deleted account or a revoked app must survive them (names are resolved when reading).
 */
export const activityEvents = sqliteTable(
  'activity_events',
  {
    id: text()
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    occurredAt: integer({ mode: 'timestamp_ms' }).notNull(),
    level: text().$type<ActivityLevel>().notNull(),
    action: text().notNull(),
    accountId: text(),
    /** `null`: the core itself. */
    appId: text(),
    /** The app that acted for the account (`artemis`); `null`: the account itself. */
    viaAppId: text(),
    details: text({ mode: 'json' }).$type<ActivityDetails>().notNull(),
  },
  (table) => [
    // Pages are read newest first, `id` breaking ties: every filter ends with these columns.
    index('activity_events_occurred_at_idx').on(table.occurredAt, table.id),
    index('activity_events_account_idx').on(table.accountId, table.occurredAt, table.id),
    index('activity_events_app_idx').on(table.appId, table.occurredAt, table.id),
    index('activity_events_via_app_idx').on(table.viaAppId, table.occurredAt, table.id),
    index('activity_events_action_idx').on(table.action, table.occurredAt, table.id),
  ],
);
