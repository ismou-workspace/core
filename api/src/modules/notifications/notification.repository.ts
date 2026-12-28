import { and, desc, eq, inArray, isNull, lt } from 'drizzle-orm';
import type { CoreDatabase } from '../../database/core-database';
import { notifications } from './notification.entity';

export type NotificationRecord = typeof notifications.$inferSelect;
export type NewNotification = Omit<NotificationRecord, 'id' | 'readAt'>;

export function createNotificationRepository(database: CoreDatabase) {
  const ofTag = (accountId: string, appId: string, tag: string) =>
    and(
      eq(notifications.accountId, accountId),
      eq(notifications.appId, appId),
      eq(notifications.tag, tag),
    );

  return {
    /** Stores it, in place of the app's earlier one of the same tag. */
    put(notification: NewNotification): NotificationRecord {
      return database.transaction((transaction) => {
        const { accountId, appId, tag } = notification;
        if (tag !== null) {
          transaction
            .delete(notifications)
            .where(ofTag(accountId, appId, tag))
            .run();
        }
        return transaction.insert(notifications).values(notification).returning().get();
      });
    },

    /** The account's latest first, of these levels. */
    list(
      accountId: string,
      levels: readonly NotificationRecord['level'][],
      limit: number,
    ): NotificationRecord[] {
      return database
        .select()
        .from(notifications)
        .where(
          and(eq(notifications.accountId, accountId), inArray(notifications.level, [...levels])),
        )
        .orderBy(desc(notifications.createdAt), desc(notifications.id))
        .limit(limit)
        .all();
    },

    markRead(accountId: string, ids: readonly string[], at: Date) {
      database
        .update(notifications)
        .set({ readAt: at })
        .where(
          and(
            eq(notifications.accountId, accountId),
            inArray(notifications.id, [...ids]),
            isNull(notifications.readAt),
          ),
        )
        .run();
    },

    markTagRead(accountId: string, appId: string, tag: string, at: Date) {
      database
        .update(notifications)
        .set({ readAt: at })
        .where(and(ofTag(accountId, appId, tag), isNull(notifications.readAt)))
        .run();
    },

    deleteTag(accountId: string, appId: string, tag: string) {
      database
        .delete(notifications)
        .where(ofTag(accountId, appId, tag))
        .run();
    },

    deleteBefore(date: Date) {
      database.delete(notifications).where(lt(notifications.createdAt, date)).run();
    },
  };
}

export type NotificationRepository = ReturnType<typeof createNotificationRepository>;
