import type { InferenceRegion } from '@ismou-workspace/artemis-contracts';
import type { SecretBox } from '@ismou-workspace/server-kit';
import { and, asc, desc, eq, isNotNull, isNull, lt } from 'drizzle-orm';
import type { ArtemisDatabase } from '../artemis-database';
import { serviceKeys } from './service-key.entity';

/** One key of an outside service, as stored and opened. */
export interface ServiceKeyRecord {
  id: string;
  service: string;
  position: number;
  key: string;
  /** Where a self-hosted service is reached. */
  url: string | null;
  /** Where its inference is kept, for a regional service. */
  region: InferenceRegion | null;
  updatedBy: string;
  updatedAt: Date;
}

const inUse = (service: string) =>
  and(eq(serviceKeys.service, service), isNull(serviceKeys.removedAt));

/** The services' keys: sealed in the database, opened as they are read. */
export function createServiceKeyRepository(database: ArtemisDatabase, secrets: SecretBox) {
  return {
    /** A service's keys, in the order Artemis uses them; a key Artemis's key can't open is left out. */
    list(service: string): ServiceKeyRecord[] {
      return database
        .select()
        .from(serviceKeys)
        .where(inUse(service))
        .orderBy(asc(serviceKeys.position))
        .all()
        .flatMap((row) => {
          const key = secrets.open(row.key);
          return key === undefined ? [] : [{ ...row, key }];
        });
    },

    /** Adds a key after the service's others. */
    add(record: Omit<ServiceKeyRecord, 'position'>): void {
      const last = database
        .select({ position: serviceKeys.position })
        .from(serviceKeys)
        .where(inUse(record.service))
        .orderBy(asc(serviceKeys.position))
        .all()
        .at(-1);
      database
        .insert(serviceKeys)
        .values({
          ...record,
          key: secrets.seal(record.key),
          position: (last?.position ?? -1) + 1,
        })
        .run();
    },

    /** Replaces every key of a service with one. */
    replace(record: Omit<ServiceKeyRecord, 'position'>): void {
      database.transaction((tx) => {
        tx.delete(serviceKeys).where(eq(serviceKeys.service, record.service)).run();
        tx.insert(serviceKeys)
          .values({ ...record, key: secrets.seal(record.key), position: 0 })
          .run();
      });
    },

    /** Keeps a service's inference to a region, or to none. */
    setRegion(service: string, region: InferenceRegion | null): void {
      database.update(serviceKeys).set({ region }).where(eq(serviceKeys.service, service)).run();
    },

    /**
     * Removes one key of a service: nothing reads it any more, and `restore` brings it back. It
     * leaves its place to the others: a removed key's position is its own, below them.
     */
    remove(service: string, id: string): void {
      database.transaction((tx) => {
        const lowest = tx
          .select({ position: serviceKeys.position })
          .from(serviceKeys)
          .where(eq(serviceKeys.service, service))
          .orderBy(asc(serviceKeys.position))
          .get();
        tx.update(serviceKeys)
          .set({ removedAt: new Date(), position: Math.min(lowest?.position ?? 0, 0) - 1 })
          .where(and(inUse(service), eq(serviceKeys.id, id)))
          .run();
      });
    },

    /** Brings a removed key back, after the others; whether there was one. */
    restore(service: string, id: string): boolean {
      return database.transaction((tx) => {
        const last = tx
          .select({ position: serviceKeys.position })
          .from(serviceKeys)
          .where(inUse(service))
          .orderBy(desc(serviceKeys.position))
          .get();
        const { changes } = tx
          .update(serviceKeys)
          .set({ removedAt: null, position: (last?.position ?? -1) + 1 })
          .where(
            and(
              eq(serviceKeys.service, service),
              eq(serviceKeys.id, id),
              isNotNull(serviceKeys.removedAt),
            ),
          )
          .run();
        return changes > 0;
      });
    },

    /** Puts a service's keys in the order given. */
    reorder(service: string, ids: readonly string[]): void {
      database.transaction((tx) => {
        const move = (id: string, position: number) =>
          tx
            .update(serviceKeys)
            .set({ position })
            .where(and(inUse(service), eq(serviceKeys.id, id)))
            .run();
        // Two steps: a position is taken by one key at a time.
        for (const offset of [1_000, 0]) {
          for (const [index, id] of ids.entries()) move(id, offset + index);
        }
      });
    },

    deleteRemovedBefore(before: Date): void {
      database.delete(serviceKeys).where(lt(serviceKeys.removedAt, before)).run();
    },

    /** Removes every key of a service. */
    deleteService(service: string): void {
      database.delete(serviceKeys).where(eq(serviceKeys.service, service)).run();
    },
  };
}

export type ServiceKeyRepository = ReturnType<typeof createServiceKeyRepository>;
