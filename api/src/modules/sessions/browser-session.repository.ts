import { and, eq, gt, isNotNull, isNull, lte, ne, or } from 'drizzle-orm';
import type { CoreDatabase } from '../../database/core-database';
import { browserSessions } from './browser-session.entity';

export interface NewBrowserSession {
  tokenHash: string;
  accountId: string;
  userAgent: string;
  createdAt: Date;
  lastSeenAt: Date;
  expiresAt: Date;
}

export type BrowserSession = typeof browserSessions.$inferSelect;

/** Neither signed out nor expired. */
const live = (now: Date) =>
  and(isNull(browserSessions.revokedAt), gt(browserSessions.expiresAt, now));

export function createBrowserSessionRepository(database: CoreDatabase) {
  const ofAccount = (accountId: string, id: string) =>
    and(eq(browserSessions.accountId, accountId), eq(browserSessions.id, id));

  return {
    create(session: NewBrowserSession) {
      database.insert(browserSessions).values(session).run();
    },

    findByToken(tokenHash: string, now: Date): BrowserSession | undefined {
      return database
        .select()
        .from(browserSessions)
        .where(and(eq(browserSessions.tokenHash, tokenHash), live(now)))
        .get();
    },

    find(accountId: string, id: string, now: Date): BrowserSession | undefined {
      return database
        .select()
        .from(browserSessions)
        .where(and(ofAccount(accountId, id), live(now)))
        .get();
    },

    listByAccount(accountId: string, now: Date): BrowserSession[] {
      return database
        .select()
        .from(browserSessions)
        .where(and(eq(browserSessions.accountId, accountId), live(now)))
        .all();
    },

    touch(id: string, now: Date) {
      database
        .update(browserSessions)
        .set({ lastSeenAt: now })
        .where(eq(browserSessions.id, id))
        .run();
    },

    linkOidcSession(tokenHash: string, accountId: string, oidcSessionUid: string) {
      database
        .update(browserSessions)
        .set({ oidcSessionUid })
        .where(
          and(eq(browserSessions.tokenHash, tokenHash), eq(browserSessions.accountId, accountId)),
        )
        .run();
    },

    /** Signed out, to be restored or purged. Its single sign-on session goes for good. */
    revoke(id: string, now: Date) {
      database
        .update(browserSessions)
        .set({ revokedAt: now, oidcSessionUid: null })
        .where(eq(browserSessions.id, id))
        .run();
    },

    /** Brings back a session signed out after `since`; `false` when there is none. */
    restore(accountId: string, id: string, since: Date): boolean {
      const { changes } = database
        .update(browserSessions)
        .set({ revokedAt: null })
        .where(
          and(
            ofAccount(accountId, id),
            isNotNull(browserSessions.revokedAt),
            gt(browserSessions.revokedAt, since),
          ),
        )
        .run();
      return changes > 0;
    },

    delete(tokenHash: string) {
      database.delete(browserSessions).where(eq(browserSessions.tokenHash, tokenHash)).run();
    },

    /**
     * Every session of the account but the one kept (the browser asking), those signed out and
     * still to be brought back included.
     */
    deleteOthersOfAccount(accountId: string, keptId: string | undefined) {
      database
        .delete(browserSessions)
        .where(
          and(
            eq(browserSessions.accountId, accountId),
            keptId ? ne(browserSessions.id, keptId) : undefined,
          ),
        )
        .run();
    },

    /** Drops the expired sessions, and those signed out before `revokedBefore`. */
    purge(now: Date, revokedBefore: Date) {
      database
        .delete(browserSessions)
        .where(
          or(lte(browserSessions.expiresAt, now), lte(browserSessions.revokedAt, revokedBefore)),
        )
        .run();
    },
  };
}

export type BrowserSessionRepository = ReturnType<typeof createBrowserSessionRepository>;
