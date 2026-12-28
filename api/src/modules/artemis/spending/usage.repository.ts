import { and, eq, gte, isNull, lt, sql } from 'drizzle-orm';
import type { ArtemisDatabase } from '../artemis-database';
import { spending, usage } from './usage.entity';

export type UsageRow = typeof usage.$inferInsert;

const cost = sql<number>`coalesce(sum(${usage.costMicros}), 0)`;

export function createUsageRepository(database: ArtemisDatabase) {
  return {
    record(row: UsageRow): void {
      database.insert(usage).values(row).run();
    },

    /** What was spent since `since`, in euros × 10⁶. */
    costSince(since: Date): number {
      return (
        database.select({ cost }).from(usage).where(gte(usage.createdAt, since)).get()?.cost ?? 0
      );
    },

    /** The same, by account, the most first. */
    costByAccount(since: Date): { accountId: string; cost: number }[] {
      return database
        .select({ accountId: usage.accountId, cost })
        .from(usage)
        .where(gte(usage.createdAt, since))
        .groupBy(usage.accountId)
        .orderBy(sql`2 desc`)
        .all();
    },

    /** The services used since `since` whose price isn't known. */
    unpricedSince(since: Date): string[] {
      return database
        .selectDistinct({ service: usage.service })
        .from(usage)
        .where(and(gte(usage.createdAt, since), isNull(usage.costMicros)))
        .all()
        .map(({ service }) => service);
    },

    deleteBefore(before: Date): void {
      database.delete(usage).where(lt(usage.createdAt, before)).run();
    },

    deleteByAccount(accountId: string): void {
      database.delete(usage).where(eq(usage.accountId, accountId)).run();
    },

    limitCents(): number | null {
      return database.select().from(spending).get()?.monthlyLimitCents ?? null;
    },

    setLimitCents(monthlyLimitCents: number | null): void {
      database
        .insert(spending)
        .values({ id: 1, monthlyLimitCents })
        .onConflictDoUpdate({ target: spending.id, set: { monthlyLimitCents } })
        .run();
    },
  };
}

export type UsageRepository = ReturnType<typeof createUsageRepository>;
