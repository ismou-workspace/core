import { sqliteTable, text } from 'drizzle-orm/sqlite-core';

/** Signing keys and cookie keys of the provider, generated once and kept across restarts. */
export const oidcSecrets = sqliteTable('oidc_secrets', {
  name: text().primaryKey(),
  /** The JSON of the secret, sealed (`SecretBox`): never in the clear. */
  value: text().notNull(),
});
