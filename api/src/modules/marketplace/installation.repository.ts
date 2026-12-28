import type { AppPackage } from '@ismou-workspace/contracts';
import { and, asc, eq, isNotNull, isNull, lte } from 'drizzle-orm';
import type { CoreDatabase } from '../../database/core-database';
import { installations } from './installation.entity';

/** An app the core runs, as it recorded it. */
export interface InstallationRecord {
  appId: string;
  repositoryId: string | null;
  package: AppPackage;
  installedBy: string | null;
  installedAt: Date;
  /** Its port at an IP address, `null` under a domain name. */
  port: number | null;
}

const toRecord = (row: typeof installations.$inferSelect): InstallationRecord => ({
  appId: row.appId,
  repositoryId: row.repositoryId,
  package: row.package,
  installedBy: row.installedBy,
  installedAt: row.installedAt,
  port: row.port,
});

export function createInstallationRepository(database: CoreDatabase) {
  return {
    list(): InstallationRecord[] {
      return database
        .select()
        .from(installations)
        .where(isNull(installations.removedAt))
        .orderBy(asc(installations.installedAt))
        .all()
        .map(toRecord);
    },

    find(appId: string): InstallationRecord | undefined {
      const row = database
        .select()
        .from(installations)
        .where(and(eq(installations.appId, appId), isNull(installations.removedAt)))
        .get();
      return row && toRecord(row);
    },

    findRemoved(appId: string): (InstallationRecord & { removedAt: Date }) | undefined {
      const row = database
        .select()
        .from(installations)
        .where(and(eq(installations.appId, appId), isNotNull(installations.removedAt)))
        .get();
      return row?.removedAt ? { ...toRecord(row), removedAt: row.removedAt } : undefined;
    },

    listRemovedBefore(before: Date): string[] {
      return database
        .select({ appId: installations.appId })
        .from(installations)
        .where(lte(installations.removedAt, before))
        .all()
        .map((row) => row.appId);
    },

    /** The ports given, to removed installations that may come back too. */
    takenPorts(): number[] {
      return database
        .select({ port: installations.port })
        .from(installations)
        .all()
        .flatMap(({ port }) => (port === null ? [] : [port]));
    },

    setPort(appId: string, port: number) {
      database.update(installations).set({ port }).where(eq(installations.appId, appId)).run();
    },

    /** `null` brings it back. */
    setRemoved(appId: string, removedAt: Date | null) {
      database.update(installations).set({ removedAt }).where(eq(installations.appId, appId)).run();
    },

    create(record: {
      appId: string;
      repositoryId: string;
      package: AppPackage;
      installedBy: string;
      port: number | null;
    }): InstallationRecord {
      const row = database
        .insert(installations)
        .values({ ...record, installedAt: new Date() })
        .returning()
        .get();
      return toRecord(row);
    },

    /** The package now running (an update). */
    replacePackage(appId: string, appPackage: AppPackage): InstallationRecord | undefined {
      const row = database
        .update(installations)
        .set({ package: appPackage })
        .where(eq(installations.appId, appId))
        .returning()
        .get();
      return row && toRecord(row);
    },

    delete(appId: string): boolean {
      return database.delete(installations).where(eq(installations.appId, appId)).run().changes > 0;
    },
  };
}

export type InstallationRepository = ReturnType<typeof createInstallationRepository>;
