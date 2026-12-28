import { coveredPermissions, type DelegablePermission } from '@ismou-workspace/contracts';
import { and, eq } from 'drizzle-orm';
import type { CoreDatabase } from '../../database/core-database';
import { appConsents } from './app-consent.entity';

export function createAppConsentRepository(database: CoreDatabase) {
  /** What the account allowed the app; none when it never did. */
  function findPermissions(accountId: string, appId: string): DelegablePermission[] {
    return (
      database
        .select({ permissions: appConsents.permissions })
        .from(appConsents)
        .where(and(eq(appConsents.accountId, accountId), eq(appConsents.appId, appId)))
        .get()?.permissions ?? []
    );
  }

  return {
    findPermissions,

    /** Whether the account ever allowed the app, whatever it asked for. */
    exists(accountId: string, appId: string): boolean {
      const consent = database
        .select({ appId: appConsents.appId })
        .from(appConsents)
        .where(and(eq(appConsents.accountId, accountId), eq(appConsents.appId, appId)))
        .get();
      return consent !== undefined;
    },

    /** Adds `permissions` to what the account allowed the app. */
    add(accountId: string, appId: string, permissions: readonly DelegablePermission[]) {
      const allowed = [...new Set([...findPermissions(accountId, appId), ...permissions])];
      const consentedAt = new Date();
      database
        .insert(appConsents)
        .values({ accountId, appId, permissions: allowed, consentedAt })
        .onConflictDoUpdate({
          target: [appConsents.accountId, appConsents.appId],
          set: { permissions: allowed, consentedAt },
        })
        .run();
    },

    /** Every account's consent to the app goes: the next sign-in asks again. */
    deleteByApp(appId: string) {
      database.delete(appConsents).where(eq(appConsents.appId, appId)).run();
    },

    /**
     * What the app may no longer ask for leaves every consent given to it: what `kept` (its
     * manifest's permissions, `*:read` covering every type) doesn't cover.
     */
    deletePermissionsOutside(appId: string, kept: readonly string[]) {
      const rows = database.select().from(appConsents).where(eq(appConsents.appId, appId)).all();
      for (const { accountId, permissions } of rows) {
        const remaining = coveredPermissions(permissions, kept);
        if (remaining.length === permissions.length) continue;
        database
          .update(appConsents)
          .set({ permissions: remaining })
          .where(and(eq(appConsents.accountId, accountId), eq(appConsents.appId, appId)))
          .run();
      }
    },
  };
}

export type AppConsentRepository = ReturnType<typeof createAppConsentRepository>;
