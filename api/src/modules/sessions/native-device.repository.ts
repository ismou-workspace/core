import { and, count, eq } from 'drizzle-orm';
import type { CoreDatabase } from '../../database/core-database';
import { nativeDevices } from './native-device.entity';

export type NativeDevice = typeof nativeDevices.$inferSelect;

export function createNativeDeviceRepository(database: CoreDatabase) {
  return {
    /** Adds the device of a grant, or renames it when the grant is allowed again. */
    save({ grantId, accountId, clientId, name }: Omit<NativeDevice, 'createdAt' | 'lastSeenAt'>) {
      const now = new Date();
      database
        .insert(nativeDevices)
        .values({ grantId, accountId, clientId, name, createdAt: now, lastSeenAt: now })
        .onConflictDoUpdate({ target: nativeDevices.grantId, set: { name, lastSeenAt: now } })
        .run();
    },

    /** Nothing happens for a grant that is no device's. */
    touch(grantId: string, now: Date) {
      database
        .update(nativeDevices)
        .set({ lastSeenAt: now })
        .where(eq(nativeDevices.grantId, grantId))
        .run();
    },

    find(accountId: string, grantId: string): NativeDevice | undefined {
      return database
        .select()
        .from(nativeDevices)
        .where(and(eq(nativeDevices.accountId, accountId), eq(nativeDevices.grantId, grantId)))
        .get();
    },

    listByAccount(accountId: string): NativeDevice[] {
      return database
        .select()
        .from(nativeDevices)
        .where(eq(nativeDevices.accountId, accountId))
        .all();
    },

    /** How many devices are signed in with a client. */
    countByClient(clientId: string): number {
      const counted = database
        .select({ devices: count() })
        .from(nativeDevices)
        .where(eq(nativeDevices.clientId, clientId))
        .get();
      return counted?.devices ?? 0;
    },

    deleteByClient(clientId: string) {
      database.delete(nativeDevices).where(eq(nativeDevices.clientId, clientId)).run();
    },

    delete(grantId: string) {
      database.delete(nativeDevices).where(eq(nativeDevices.grantId, grantId)).run();
    },
  };
}

export type NativeDeviceRepository = ReturnType<typeof createNativeDeviceRepository>;
