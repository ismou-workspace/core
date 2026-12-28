import { index, integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import type { AdapterPayload } from 'oidc-provider';

/**
 * Storage of `oidc-provider` models (sessions, grants, codes, tokens, interactions...).
 * Lookup columns are extracted from the payload so grants can be revoked per account or client.
 */
export const oidcRecords = sqliteTable(
  'oidc_records',
  {
    model: text().notNull(),
    id: text().notNull(),
    payload: text({ mode: 'json' }).$type<AdapterPayload>().notNull(),
    grantId: text(),
    uid: text(),
    userCode: text(),
    accountId: text(),
    clientId: text(),
    expiresAt: integer({ mode: 'timestamp_ms' }),
  },
  (table) => [
    primaryKey({ columns: [table.model, table.id] }),
    index('oidc_records_grant_id_index').on(table.grantId),
    index('oidc_records_uid_index').on(table.uid),
    index('oidc_records_account_id_index').on(table.accountId),
    index('oidc_records_client_id_index').on(table.clientId),
  ],
);
