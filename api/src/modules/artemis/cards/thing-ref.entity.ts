import type { EntityPointer } from '@ismou-workspace/contracts';
import { integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/** The things Artemis was told of, by the ref answers name them with. */
export const thingRefs = sqliteTable(
  'artemis_thing_refs',
  {
    accountId: text().notNull(),
    ref: text().notNull(),
    type: text().notNull(),
    providerId: text().notNull(),
    ownerId: text().notNull(),
    entityId: text().notNull(),
    /** The share it is reached through; `null`: the person's own. */
    via: text({ mode: 'json' }).$type<EntityPointer>(),
    seenAt: integer({ mode: 'timestamp_ms' }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.accountId, table.ref] })],
);
