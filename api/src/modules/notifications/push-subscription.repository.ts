import type { PushSubscriptionInput } from '@ismou-workspace/core-contracts';
import { and, eq, gt, isNull, or } from 'drizzle-orm';
import type { CoreDatabase } from '../../database/core-database';
import { browserSessions } from '../sessions/browser-session.entity';
import { pushSubscriptions } from './push-subscription.entity';

export type PushSubscriptionRecord = typeof pushSubscriptions.$inferSelect;

export function createPushSubscriptionRepository(database: CoreDatabase) {
  return {
    /** A browser session's one subscription, in place of its earlier one. */
    put(browserSessionId: string, accountId: string, { endpoint, keys }: PushSubscriptionInput) {
      database.transaction((transaction) => {
        transaction
          .delete(pushSubscriptions)
          .where(
            or(
              eq(pushSubscriptions.browserSessionId, browserSessionId),
              eq(pushSubscriptions.endpoint, endpoint),
            ),
          )
          .run();
        transaction
          .insert(pushSubscriptions)
          .values({
            browserSessionId,
            accountId,
            endpoint,
            p256dh: keys.p256dh,
            auth: keys.auth,
            createdAt: new Date(),
          })
          .run();
      });
    },

    /** Those of the account's browsers still signed in. */
    listForAccount(accountId: string, now: Date): PushSubscriptionRecord[] {
      return database
        .select({ subscription: pushSubscriptions })
        .from(pushSubscriptions)
        .innerJoin(browserSessions, eq(browserSessions.id, pushSubscriptions.browserSessionId))
        .where(
          and(
            eq(pushSubscriptions.accountId, accountId),
            gt(browserSessions.expiresAt, now),
            isNull(browserSessions.revokedAt),
          ),
        )
        .all()
        .map(({ subscription }) => subscription);
    },

    delete(id: string) {
      database.delete(pushSubscriptions).where(eq(pushSubscriptions.id, id)).run();
    },

    deleteBySession(browserSessionId: string) {
      database
        .delete(pushSubscriptions)
        .where(eq(pushSubscriptions.browserSessionId, browserSessionId))
        .run();
    },
  };
}

export type PushSubscriptionRepository = ReturnType<typeof createPushSubscriptionRepository>;
