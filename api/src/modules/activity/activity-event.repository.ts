import type { ActivityDetails, ActivityLevel } from '@ismou-workspace/contracts';
import { and, desc, eq, gte, inArray, isNull, lt, lte, or, type SQL } from 'drizzle-orm';
import type { CoreDatabase } from '../../database/core-database';
import { activityEvents } from './activity-event.entity';

/** One stored event, before its account and app are resolved for display. */
export interface ActivityRecord {
  id: string;
  occurredAt: Date;
  level: ActivityLevel;
  action: string;
  accountId: string | null;
  appId: string | null;
  viaAppId: string | null;
  details: ActivityDetails;
}

export type NewActivityRecord = Omit<ActivityRecord, 'id'>;

/** Where a page starts: strictly older than this event. */
export interface ActivityPosition {
  occurredAt: Date;
  id: string;
}

export interface ActivityFilter {
  accountId?: string;
  /** `null`: the core's own events. */
  appId?: string | null;
  viaAppId?: string;
  levels?: readonly ActivityLevel[];
  action?: string;
  from?: Date;
  to?: Date;
  before?: ActivityPosition;
}

export function createActivityEventRepository(database: CoreDatabase) {
  return {
    create(record: NewActivityRecord): ActivityRecord {
      return database.insert(activityEvents).values(record).returning().get();
    },

    /** Newest first. */
    list(filter: ActivityFilter, limit: number): ActivityRecord[] {
      const conditions: (SQL | undefined)[] = [
        filter.accountId !== undefined ? eq(activityEvents.accountId, filter.accountId) : undefined,
        filter.appId === null ? isNull(activityEvents.appId) : undefined,
        filter.appId ? eq(activityEvents.appId, filter.appId) : undefined,
        filter.viaAppId ? eq(activityEvents.viaAppId, filter.viaAppId) : undefined,
        filter.levels ? inArray(activityEvents.level, [...filter.levels]) : undefined,
        filter.action !== undefined ? eq(activityEvents.action, filter.action) : undefined,
        filter.from ? gte(activityEvents.occurredAt, filter.from) : undefined,
        filter.to ? lte(activityEvents.occurredAt, filter.to) : undefined,
        filter.before
          ? or(
              lt(activityEvents.occurredAt, filter.before.occurredAt),
              and(
                eq(activityEvents.occurredAt, filter.before.occurredAt),
                lt(activityEvents.id, filter.before.id),
              ),
            )
          : undefined,
      ];
      return database
        .select()
        .from(activityEvents)
        .where(and(...conditions))
        .orderBy(desc(activityEvents.occurredAt), desc(activityEvents.id))
        .limit(limit)
        .all();
    },

    /** Returns how many events were deleted. */
    deleteOlderThan(date: Date): number {
      return database.delete(activityEvents).where(lt(activityEvents.occurredAt, date)).run()
        .changes;
    },
  };
}

export type ActivityEventRepository = ReturnType<typeof createActivityEventRepository>;
