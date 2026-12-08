import type { EnrolledNativeClient, NativeClientManifest } from '@ismou-workspace/core-contracts';
import { asc, eq } from 'drizzle-orm';
import type { CoreDatabase } from '../../database/core-database';
import { nativeClients } from './native-client.entity';

type NativeClientRow = typeof nativeClients.$inferSelect;

/** An enrolled native client: what administrators see, and the manifest behind it. */
export interface RegisteredNativeClient {
  client: EnrolledNativeClient;
  /** The manifest in force: the OAuth client is made of it. */
  manifest: NativeClientManifest;
}

const toRegistered = ({ manifest, enrolledAt }: NativeClientRow): RegisteredNativeClient => ({
  client: {
    id: manifest.id,
    name: manifest.name,
    description: manifest.description ?? null,
    permissions: manifest.permissions,
    redirectUris: manifest.redirectUris,
    enrolledAt: enrolledAt.toISOString(),
    builtIn: false,
  },
  manifest,
});

export function createNativeClientRepository(database: CoreDatabase) {
  return {
    list(): RegisteredNativeClient[] {
      return database
        .select()
        .from(nativeClients)
        .orderBy(asc(nativeClients.id))
        .all()
        .map(toRegistered);
    },

    find(id: string): RegisteredNativeClient | undefined {
      const row = database.select().from(nativeClients).where(eq(nativeClients.id, id)).get();
      return row && toRegistered(row);
    },

    /** Stores an enrolled native client, replacing the enrollment of the same id. */
    enroll(manifest: NativeClientManifest, enrolledBy: string | null): RegisteredNativeClient {
      const values = { manifest, enrolledBy, enrolledAt: new Date() };
      const row = database
        .insert(nativeClients)
        .values({ id: manifest.id, ...values })
        .onConflictDoUpdate({ target: nativeClients.id, set: values })
        .returning()
        .get();
      return toRegistered(row);
    },

    delete(id: string) {
      database.delete(nativeClients).where(eq(nativeClients.id, id)).run();
    },
  };
}

export type NativeClientRepository = ReturnType<typeof createNativeClientRepository>;
