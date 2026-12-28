import { and, eq } from 'drizzle-orm';
import type { ArtemisDatabase } from '../artemis-database';
import { seenAddresses } from './seen-address.entity';
import { normalizeAddress } from './seen-addresses';

export function createSeenAddressRepository(database: ArtemisDatabase) {
  return {
    add(accountId: string, address: string): void {
      const normal = normalizeAddress(address);
      if (!normal) return;
      database
        .insert(seenAddresses)
        .values({ accountId, address: normal, host: new URL(normal).hostname, seenAt: new Date() })
        .onConflictDoNothing()
        .run();
    },

    has(accountId: string, address: string): boolean {
      const normal = normalizeAddress(address);
      if (!normal) return false;
      return (
        database
          .select({ host: seenAddresses.host })
          .from(seenAddresses)
          .where(and(eq(seenAddresses.accountId, accountId), eq(seenAddresses.address, normal)))
          .get() !== undefined
      );
    },

    hasHost(accountId: string, host: string): boolean {
      return (
        database
          .select({ host: seenAddresses.host })
          .from(seenAddresses)
          .where(and(eq(seenAddresses.accountId, accountId), eq(seenAddresses.host, host)))
          .get() !== undefined
      );
    },

    deleteByAccount(accountId: string): void {
      database.delete(seenAddresses).where(eq(seenAddresses.accountId, accountId)).run();
    },
  };
}

export type SeenAddressRepository = ReturnType<typeof createSeenAddressRepository>;
