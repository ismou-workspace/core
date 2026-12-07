import {
  APP_PROTOCOL_PATHS,
  type AppCapabilities,
  type AppManifest,
  appEndpoint,
  type EnrolledApp,
} from '@ismou-workspace/contracts';
import { asc, eq, max } from 'drizzle-orm';
import type { CoreDatabase } from '../../database/core-database';
import { apps } from './app.entity';

type AppRow = typeof apps.$inferSelect;

/** An enrolled app: what administrators see, and the manifests behind it. */
export interface RegisteredApp {
  app: EnrolledApp;
  /** The manifest in force: the OAuth client is made of it. */
  manifest: AppManifest;
  /** A manifest waiting for an administrator's approval. */
  pendingManifest: AppManifest | null;
}

export const capabilitiesOf = (manifest: AppManifest): AppCapabilities => ({
  name: manifest.name,
  description: manifest.description ?? null,
  url: manifest.url,
  permissions: manifest.permissions,
  types: manifest.types,
  provides: manifest.provides,
  kinds: manifest.kinds ?? {},
  handles: manifest.handles ?? {},
  listed: manifest.listed ?? true,
  assistant: manifest.assistant ?? null,
  providers: manifest.providers ?? {},
});

const toRegisteredApp = (row: AppRow): RegisteredApp => ({
  app: {
    id: row.id,
    ...capabilitiesOf(row.manifest),
    iconUrl: appEndpoint(row.url, APP_PROTOCOL_PATHS.icon),
    enrolledAt: row.enrolledAt.toISOString(),
    pendingUpdate:
      row.pendingManifest && row.pendingManifestReceivedAt
        ? {
            ...capabilitiesOf(row.pendingManifest),
            receivedAt: row.pendingManifestReceivedAt.toISOString(),
          }
        : null,
  },
  manifest: row.manifest,
  pendingManifest: row.pendingManifest,
});

export function createAppRepository(database: CoreDatabase) {
  const findRow = (column: typeof apps.id | typeof apps.url, value: string) =>
    database.select().from(apps).where(eq(column, value)).get();

  return {
    /** In the administrators’ order; by id among equals. */
    list(): RegisteredApp[] {
      return database
        .select()
        .from(apps)
        .orderBy(asc(apps.position), asc(apps.id))
        .all()
        .map(toRegisteredApp);
    },

    find(id: string): RegisteredApp | undefined {
      const row = findRow(apps.id, id);
      return row && toRegisteredApp(row);
    },

    findByUrl(url: string): RegisteredApp | undefined {
      const row = findRow(apps.url, url);
      return row && toRegisteredApp(row);
    },

    /**
     * Stores an enrolled app, replacing the enrollment of the same id but keeping its place and
     * enrollment date. A new app comes last.
     */
    enroll(manifest: AppManifest, enrolledBy: string): RegisteredApp {
      const values = { url: manifest.url, manifest, pendingManifest: null, enrolledBy };
      return database.transaction((transaction) => {
        const last = transaction
          .select({ position: max(apps.position) })
          .from(apps)
          .get();
        const row = transaction
          .insert(apps)
          .values({
            id: manifest.id,
            ...values,
            pendingManifestReceivedAt: null,
            enrolledAt: new Date(),
            position: (last?.position ?? -1) + 1,
          })
          .onConflictDoUpdate({
            target: apps.id,
            set: { ...values, pendingManifestReceivedAt: null, enrolledAt: new Date() },
          })
          .returning()
          .get();
        return toRegisteredApp(row);
      });
    },

    /** Puts a manifest in force, dropping any pending one. */
    replaceManifest(id: string, manifest: AppManifest): RegisteredApp | undefined {
      const row = database
        .update(apps)
        .set({
          url: manifest.url,
          manifest,
          pendingManifest: null,
          pendingManifestReceivedAt: null,
        })
        .where(eq(apps.id, id))
        .returning()
        .get();
      return row && toRegisteredApp(row);
    },

    /** Keeps a manifest for an administrator to approve (`null`: none any more). */
    replacePendingManifest(id: string, manifest: AppManifest | null): RegisteredApp | undefined {
      const row = database
        .update(apps)
        .set({
          pendingManifest: manifest,
          pendingManifestReceivedAt: manifest ? new Date() : null,
        })
        .where(eq(apps.id, id))
        .returning()
        .get();
      return row && toRegisteredApp(row);
    },

    /** Puts the apps in the order of `appIds`, which holds every enrolled app. */
    reorder(appIds: string[]) {
      database.transaction((transaction) => {
        appIds.forEach((id, position) => {
          transaction.update(apps).set({ position }).where(eq(apps.id, id)).run();
        });
      });
    },

    delete(id: string) {
      database.delete(apps).where(eq(apps.id, id)).run();
    },
  };
}

export type AppRepository = ReturnType<typeof createAppRepository>;
