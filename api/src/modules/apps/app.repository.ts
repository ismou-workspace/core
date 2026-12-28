import type { AppManifest } from '@ismou-workspace/contracts';
import type { AppCapabilities, EnrolledApp } from '@ismou-workspace/core-contracts';
import { and, asc, eq, isNotNull, isNull, lte, max, or } from 'drizzle-orm';
import type { CoreDatabase } from '../../database/core-database';
import { apps } from './app.entity';
import { appIcons } from './app-icon.entity';
import { appIconUrl } from './app-icon.service';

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
  providers: manifest.providers ?? {},
  tint: manifest.tint ?? null,
  goKey: manifest.goKey ?? null,
  settings: manifest.settings ?? null,
  commands: manifest.commands ?? [],
  opens: manifest.opens ?? {},
  search: manifest.search ?? null,
});

/** `iconVersion`: that of the core's copy of its icon, if it has one. */
const toRegisteredApp = (
  coreUrl: string,
  row: AppRow,
  iconVersion: string | null,
): RegisteredApp => ({
  app: {
    id: row.id,
    ...capabilitiesOf(row.manifest),
    iconUrl: appIconUrl(coreUrl, row, iconVersion),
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

export interface AppRepositoryOptions {
  /** The core's own URL: it serves the apps' icons (`appIconUrl`). */
  coreUrl: string;
}

export function createAppRepository(database: CoreDatabase, { coreUrl }: AppRepositoryOptions) {
  /** The apps with the version of their icon's copy. */
  const selectApps = () =>
    database
      .select({ app: apps, iconVersion: appIcons.version })
      .from(apps)
      .leftJoin(appIcons, eq(appIcons.appId, apps.id));

  /** A removed app is found by nothing but what brings it back or purges it. */
  const findBy = (column: typeof apps.id | typeof apps.url, value: string) => {
    const found = selectApps()
      .where(and(eq(column, value), isNull(apps.removedAt)))
      .get();
    return found && toRegisteredApp(coreUrl, found.app, found.iconVersion);
  };

  /** A row just written, with its icon's version. */
  const registered = (row: AppRow) => {
    const icon = database
      .select({ version: appIcons.version })
      .from(appIcons)
      .where(eq(appIcons.appId, row.id))
      .get();
    return toRegisteredApp(coreUrl, row, icon?.version ?? null);
  };

  return {
    /** In the administrators’ order; by id among equals. */
    list(): RegisteredApp[] {
      return selectApps()
        .where(isNull(apps.removedAt))
        .orderBy(asc(apps.position), asc(apps.id))
        .all()
        .map(({ app, iconVersion }) => toRegisteredApp(coreUrl, app, iconVersion));
    },

    find(id: string): RegisteredApp | undefined {
      return findBy(apps.id, id);
    },

    findByUrl(url: string): RegisteredApp | undefined {
      return findBy(apps.url, url);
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
        return registered(row);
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
      return row && registered(row);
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
      return row && registered(row);
    },

    /** Puts the apps in the order of `appIds`, which holds every enrolled app. */
    reorder(appIds: string[]) {
      database.transaction((transaction) => {
        appIds.forEach((id, position) => {
          transaction.update(apps).set({ position }).where(eq(apps.id, id)).run();
        });
      });
    },

    /** Leaves the row, hidden, for Undo to bring back. */
    markRemoved(id: string, restores: { installation: boolean }, removedAt: Date) {
      database
        .update(apps)
        .set({ removedAt, removalRestores: restores })
        .where(eq(apps.id, id))
        .run();
    },

    unmarkRemoved(id: string) {
      database
        .update(apps)
        .set({ removedAt: null, removalRestores: null })
        .where(eq(apps.id, id))
        .run();
    },

    findRemoved(id: string) {
      const row = database
        .select()
        .from(apps)
        .where(and(eq(apps.id, id), isNotNull(apps.removedAt)))
        .get();
      return (
        row?.removedAt && {
          removedAt: row.removedAt,
          restores: row.removalRestores ?? { installation: false },
          ...toRegisteredApp(coreUrl, row, null),
        }
      );
    },

    /** The removed apps of an id or an address: in the way of enrolling either again. */
    listRemovedAt(id: string, url: string): string[] {
      return database
        .select({ id: apps.id })
        .from(apps)
        .where(and(isNotNull(apps.removedAt), or(eq(apps.id, id), eq(apps.url, url))))
        .all()
        .map((row) => row.id);
    },

    listRemovedBefore(before: Date): string[] {
      return database
        .select({ id: apps.id })
        .from(apps)
        .where(lte(apps.removedAt, before))
        .all()
        .map((row) => row.id);
    },

    delete(id: string) {
      database.delete(apps).where(eq(apps.id, id)).run();
    },
  };
}

export type AppRepository = ReturnType<typeof createAppRepository>;
