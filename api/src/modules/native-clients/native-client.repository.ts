import type { EnrolledNativeClient, NativeClientManifest } from '@ismou-workspace/core-contracts';
import { and, asc, eq, isNull } from 'drizzle-orm';
import type { CoreDatabase } from '../../database/core-database';
import { nativeClients } from './native-client.entity';

type NativeClientRow = typeof nativeClients.$inferSelect;

/** An enrolled native client: what administrators see, and the manifest behind it. */
export interface RegisteredNativeClient {
  client: EnrolledNativeClient;
  /** The manifest in force: the OAuth client is made of it. */
  manifest: NativeClientManifest;
}

const toRegistered = ({
  manifest,
  enrolledAt,
  removedAt,
}: NativeClientRow): RegisteredNativeClient => ({
  client: {
    id: manifest.id,
    name: manifest.name,
    description: manifest.description ?? null,
    permissions: manifest.permissions,
    redirectUris: manifest.redirectUris,
    enrolledAt: enrolledAt.toISOString(),
    builtIn: false,
    removedAt: removedAt?.toISOString() ?? null,
    devices: 0,
  },
  manifest,
});

export function createNativeClientRepository(database: CoreDatabase) {
  return {
    /** Every client, the removed ones included: they stay listed. */
    list(): RegisteredNativeClient[] {
      return database
        .select()
        .from(nativeClients)
        .orderBy(asc(nativeClients.id))
        .all()
        .map(toRegistered);
    },

    /** A client that may sign people in: not a removed one. */
    find(id: string): RegisteredNativeClient | undefined {
      const row = database
        .select()
        .from(nativeClients)
        .where(and(eq(nativeClients.id, id), isNull(nativeClients.removedAt)))
        .get();
      return row && toRegistered(row);
    },

    findAny(id: string): RegisteredNativeClient | undefined {
      const row = database.select().from(nativeClients).where(eq(nativeClients.id, id)).get();
      return row && toRegistered(row);
    },

    /** Stores an enrolled native client, replacing the enrollment of the same id. */
    enroll(manifest: NativeClientManifest, enrolledBy: string | null): RegisteredNativeClient {
      const values = { manifest, enrolledBy, enrolledAt: new Date(), removedAt: null };
      const row = database
        .insert(nativeClients)
        .values({ id: manifest.id, ...values })
        .onConflictDoUpdate({ target: nativeClients.id, set: values })
        .returning()
        .get();
      return toRegistered(row);
    },

    markRemoved(id: string) {
      database
        .update(nativeClients)
        .set({ removedAt: new Date() })
        .where(eq(nativeClients.id, id))
        .run();
    },
  };
}

export type NativeClientRepository = ReturnType<typeof createNativeClientRepository>;
