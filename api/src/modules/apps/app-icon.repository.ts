import { createHash } from 'node:crypto';
import { eq } from 'drizzle-orm';
import type { CoreDatabase } from '../../database/core-database';
import { appIcons } from './app-icon.entity';

/** An app's icon, as the core keeps it. */
export interface StoredAppIcon {
  content: Buffer;
  contentType: string;
  version: string;
}

/** A short hash of the icon and its type: another icon, another version. */
const versionOf = (content: Uint8Array, contentType: string) =>
  createHash('sha256').update(contentType).update(content).digest('base64url').slice(0, 16);

export function createAppIconRepository(database: CoreDatabase) {
  return {
    find(appId: string): StoredAppIcon | undefined {
      return database
        .select({
          content: appIcons.content,
          contentType: appIcons.contentType,
          version: appIcons.version,
        })
        .from(appIcons)
        .where(eq(appIcons.appId, appId))
        .get();
    },

    /** The version of the app's copy, or `null` without one. */
    versionOf(appId: string): string | null {
      return (
        database
          .select({ version: appIcons.version })
          .from(appIcons)
          .where(eq(appIcons.appId, appId))
          .get()?.version ?? null
      );
    },

    /** Keeps `content` as the app's icon, replacing its copy. Throws once the app is gone. */
    save(appId: string, content: Uint8Array, contentType: string) {
      const values = {
        content: Buffer.from(content),
        contentType,
        version: versionOf(content, contentType),
        updatedAt: new Date(),
      };
      database
        .insert(appIcons)
        .values({ appId, ...values })
        .onConflictDoUpdate({ target: appIcons.appId, set: values })
        .run();
    },
  };
}

export type AppIconRepository = ReturnType<typeof createAppIconRepository>;
