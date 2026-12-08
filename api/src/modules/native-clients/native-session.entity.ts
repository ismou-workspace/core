import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { accounts } from '../accounts/account.entity';

/**
 * Session codes (`NATIVE_SESSION`): what a native client got for one app, from an account's
 * access token it holds, for that app to redeem once. Stored hashed.
 */
export const nativeSessionCodes = sqliteTable('native_session_codes', {
  codeHash: text().primaryKey(),
  accountId: text()
    .notNull()
    .references(() => accounts.id, { onDelete: 'cascade' }),
  /** The app it opens a session of. */
  appId: text().notNull(),
  /** The native client it was issued to. */
  clientId: text().notNull(),
  /** The native client's grant the access token belonged to: the session is bound to it. */
  nativeGrantId: text().notNull(),
  expiresAt: integer({ mode: 'timestamp_ms' }).notNull(),
});

/**
 * Native sessions: the OIDC grant an app got for an account by redeeming a session code, bound to
 * the native client's grant it came from. That grant ending ends this one, and the app hears of it
 * (back-channel logout, `sid`). No foreign key on the account: a deleted account's sessions are
 * still found, to tell their apps.
 */
export const nativeSessions = sqliteTable(
  'native_sessions',
  {
    /** The app's grant. */
    grantId: text().primaryKey(),
    appId: text().notNull(),
    accountId: text().notNull(),
    /** The session id its ID tokens carry, which back-channel logout names. */
    sid: text().notNull(),
    /** The native client whose grant it is bound to. */
    clientId: text().notNull(),
    nativeGrantId: text().notNull(),
    createdAt: integer({ mode: 'timestamp_ms' }).notNull(),
  },
  (table) => [
    index('native_sessions_native_grant_id_index').on(table.nativeGrantId),
    index('native_sessions_account_id_index').on(table.accountId),
    index('native_sessions_client_id_index').on(table.clientId),
    index('native_sessions_app_id_index').on(table.appId),
  ],
);
