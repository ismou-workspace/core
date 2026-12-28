import { eq, lte } from 'drizzle-orm';
import type { CoreDatabase } from '../../database/core-database';
import { nativeSessionCodes, nativeSessions } from './native-session.entity';

/** A session code, as issued to a native client (its hash aside). */
export interface NativeSessionCode {
  accountId: string;
  appId: string;
  /** The native client it was issued to. */
  clientId: string;
  nativeGrantId: string;
  expiresAt: Date;
}

/** An app's grant opened from a session code, bound to the native client's grant. */
export interface NativeSession {
  /** The app's grant. */
  grantId: string;
  appId: string;
  accountId: string;
  sid: string;
  /** The native client. */
  clientId: string;
  nativeGrantId: string;
}

const toSession = ({
  grantId,
  appId,
  accountId,
  sid,
  clientId,
  nativeGrantId,
}: typeof nativeSessions.$inferSelect): NativeSession => ({
  grantId,
  appId,
  accountId,
  sid,
  clientId,
  nativeGrantId,
});

export function createNativeSessionRepository(database: CoreDatabase) {
  const listWhere = (condition: ReturnType<typeof eq>) =>
    database.select().from(nativeSessions).where(condition).all().map(toSession);

  return {
    /** Stores a session code by its hash; the expired ones go. */
    createCode(codeHash: string, code: NativeSessionCode) {
      database
        .delete(nativeSessionCodes)
        .where(lte(nativeSessionCodes.expiresAt, new Date()))
        .run();
      database
        .insert(nativeSessionCodes)
        .values({ codeHash, ...code })
        .run();
    },

    /** Takes a session code out, once: `undefined` when unknown, already used or expired. */
    consumeCode(codeHash: string, now: Date): NativeSessionCode | undefined {
      const row = database
        .delete(nativeSessionCodes)
        .where(eq(nativeSessionCodes.codeHash, codeHash))
        .returning()
        .get();
      if (!row || row.expiresAt.getTime() <= now.getTime()) return undefined;
      const { codeHash: _hash, ...code } = row;
      return code;
    },

    create(session: NativeSession) {
      database
        .insert(nativeSessions)
        .values({ ...session, createdAt: new Date() })
        .run();
    },

    find(grantId: string): NativeSession | undefined {
      const row = database
        .select()
        .from(nativeSessions)
        .where(eq(nativeSessions.grantId, grantId))
        .get();
      return row && toSession(row);
    },

    listByNativeGrant: (nativeGrantId: string) =>
      listWhere(eq(nativeSessions.nativeGrantId, nativeGrantId)),
    listByAccount: (accountId: string) => listWhere(eq(nativeSessions.accountId, accountId)),
    /** The sessions bound to grants of a native client. */
    listByClient: (clientId: string) => listWhere(eq(nativeSessions.clientId, clientId)),

    delete(grantId: string) {
      database.delete(nativeSessions).where(eq(nativeSessions.grantId, grantId)).run();
    },

    deleteByApp(appId: string) {
      database.delete(nativeSessions).where(eq(nativeSessions.appId, appId)).run();
    },
  };
}

export type NativeSessionRepository = ReturnType<typeof createNativeSessionRepository>;
