import { isDeepStrictEqual } from 'node:util';
import {
  type AppManifest,
  InvalidAppUrlError,
  isAnyTypePermission,
  isLoopbackUrl,
  isTypePermission,
  normalizeAppUrl,
  parseTypePermission,
  READ_PERMISSION,
  SECURITY_EVENTS,
} from '@ismou-workspace/contracts';
import type {
  EnrolledApp,
  EnrollmentRequest,
  EnrollmentReview,
  EnrollmentWarningCode,
} from '@ismou-workspace/core-contracts';
import type { Logger } from '@ismou-workspace/server-kit';
import { HTTPException } from 'hono/http-exception';
import type { RecordActivity } from '../activity/activity-log.service';
import { ARTEMIS_APP_ID } from '../artemis/platform';
import type { AppConsentRepository } from '../consents/app-consent.repository';
import { bringsNewTypes, typeConflicts } from '../entity-types/entity-type.service';
import type { AppGateway } from './app.gateway';
import type { AppRepository, RegisteredApp } from './app.repository';
import { REMOVAL_UNDO_MS, restorable } from './removal';
import type { SecurityEventService } from './security-event.service';

export interface AppServiceOptions {
  /** The core's own origin: it never enrolls itself. */
  coreUrl: string;
  apps: AppRepository;
  appGateway: Pick<AppGateway, 'fetchManifest'>;
  securityEvents: Pick<SecurityEventService, 'deliver'>;
  /** Drops every grant and token issued to an app (its client id), so it signs in again. */
  revokeClient: (appId: string) => void;
  /** The apps changed (enrolled, updated, revoked, reordered): pages read them again. */
  appsChanged: () => void;
  /** Native clients share the namespace of client ids: no app takes one of their ids. */
  isNativeClient: (clientId: string) => boolean;
  /** The consents accounts gave apps: they never outlast the app, nor exceed its manifest. */
  consents: Pick<AppConsentRepository, 'deleteByApp' | 'deletePermissionsOutside'>;
  /** Deletes the files an app stored on the core. */
  deleteAppFiles: (appId: string) => void;
  /**
   * Copies the icon the app at a URL serves (`AppIconService.refresh`): never throws, a failure
   * keeps the previous copy.
   */
  refreshIcon: (appId: string, appUrl: string) => Promise<void>;
  /** Writes to the activity log (never throws). */
  recordActivity: RecordActivity;
  /** Where an app that could not be told it was revoked is logged. */
  logger: Logger;
}

const isSubsetOf = <T>(subset: readonly T[], set: readonly T[]) =>
  subset.every((value) => set.includes(value));

/** Whether `next` provides a type or an operation `current` doesn't. */
const providesMore = (current: AppManifest, next: AppManifest) =>
  Object.entries(next.provides).some(
    ([typeId, { operations }]) =>
      !isSubsetOf(operations, current.provides[typeId]?.operations ?? []),
  );

/**
 * Whether `next` supports a kind `current` doesn't, or offers a template for a kind that had
 * none: other apps would start showing it, and creating entities from what it serves. Another
 * icon or another template path for a kind already supported, with a template already, widens
 * nothing: the app serves both at its own address, and could change their contents anyway.
 */
const supportsMore = (current: AppManifest, next: AppManifest) =>
  Object.entries(next.kinds ?? {}).some(([typeId, supported]) =>
    supported.some(({ kind, template }) => {
      const known = current.kinds?.[typeId]?.find((candidate) => candidate.kind === kind);
      return !known || (template !== undefined && known.template === undefined);
    }),
  );

/**
 * Whether `next` handles an action on a kind `current` doesn't: other apps would start sending
 * people (and the core, entities) to it. Being listed or not widens nothing.
 */
const handlesMore = (current: AppManifest, next: AppManifest) =>
  Object.entries(next.handles ?? {}).some(([typeId, actions]) =>
    Object.entries(actions).some(([action, kinds]) =>
      kinds.some((kind) => !current.handles?.[typeId]?.[action]?.includes(kind)),
    ),
  );

/**
 * Whether `next` shows in more of the platform's own places: settings drawn inside Ismou, a
 * scheme it opens, a command of the bar, a search page.
 */
const offersMore = (current: AppManifest, next: AppManifest) =>
  !isSubsetOf(next.settings?.scopes ?? [], current.settings?.scopes ?? []) ||
  !isSubsetOf(Object.keys(next.opens ?? {}), Object.keys(current.opens ?? {})) ||
  !isSubsetOf(
    (next.commands ?? []).map(({ id }) => id),
    (current.commands ?? []).map(({ id }) => id),
  ) ||
  (next.search !== undefined && current.search === undefined);

/** Whether moving from `current` to `next` asks for more trust: an administrator decides then. */
function widensTrust(current: AppManifest, next: AppManifest): boolean {
  return (
    next.url !== current.url ||
    !isSubsetOf(next.permissions, current.permissions) ||
    bringsNewTypes(current.types, next.types) ||
    providesMore(current, next) ||
    supportsMore(current, next) ||
    handlesMore(current, next) ||
    offersMore(current, next)
  );
}

/** Tokens carry permissions only: other changes leave them valid. */
const hasSamePermissions = (current: AppManifest, next: AppManifest) =>
  isDeepStrictEqual(current.permissions, next.permissions);

/** Anything but reading: `account:write`, `calendar.event:write`... */
function isSensitive(permission: string): boolean {
  const action = isTypePermission(permission)
    ? parseTypePermission(permission).permission
    : permission.slice(permission.lastIndexOf(':') + 1);
  return action !== READ_PERMISSION;
}

function warningsFor(manifest: AppManifest, replaced: boolean): EnrollmentWarningCode[] {
  const warnings: EnrollmentWarningCode[] = [];
  if (new URL(manifest.url).protocol !== 'https:' && !isLoopbackUrl(manifest.url)) {
    warnings.push('insecure_transport');
  }
  if (replaced) warnings.push('replaces_enrolled_app');
  if (manifest.permissions.some(isSensitive)) warnings.push('sensitive_permissions');
  if (manifest.permissions.some(isAnyTypePermission)) warnings.push('any_type_permissions');
  if (manifest.settings) warnings.push('asks_settings');
  return warnings;
}

const activityDetails = (manifest: AppManifest) => ({
  name: manifest.name,
  url: manifest.url,
  permissions: manifest.permissions,
  // The type ids only: details stay small.
  provides: Object.keys(manifest.provides),
  kinds: Object.keys(manifest.kinds ?? {}),
  handles: Object.keys(manifest.handles ?? {}),
});

/**
 * The registry of enrolled apps: enrollment of a manifest an administrator pasted, updates the
 * apps send themselves, revocation (see docs/architecture/enrollment.md).
 */
export function createAppService({
  coreUrl,
  apps,
  appGateway,
  securityEvents,
  revokeClient,
  appsChanged,
  isNativeClient,
  consents,
  deleteAppFiles,
  refreshIcon,
  recordActivity,
  logger,
}: AppServiceOptions) {
  function getRegistered(appId: string): RegisteredApp {
    const registered = apps.find(appId);
    if (!registered) throw new HTTPException(404, { message: 'App not found.' });
    return registered;
  }

  /** An app URL as `normalizeAppUrl` writes it, or a 400. */
  function normalized(url: string): string {
    try {
      return normalizeAppUrl(url);
    } catch (error) {
      if (error instanceof InvalidAppUrlError) {
        throw new HTTPException(400, { message: error.message });
      }
      throw error;
    }
  }

  /**
   * The URL must be an origin of the app's own: not the core's, nor another app's.
   */
  function checkAddress(manifest: AppManifest) {
    const url = normalized(manifest.url);
    if (url !== manifest.url) {
      throw new HTTPException(400, { message: `The app URL must be written ${url}.` });
    }
    if (url === new URL(coreUrl).origin) {
      throw new HTTPException(400, { message: 'An app needs an address of its own.' });
    }
    const taken = apps.list().find(({ app }) => app.id !== manifest.id && app.url === url);
    if (taken) {
      throw new HTTPException(409, {
        message: `Another app (${taken.app.name}) is enrolled at ${url}.`,
      });
    }
  }

  /**
   * Its types must agree with those of the other enrolled apps: one id and version, one
   * definition. Pending updates are checked again when approved.
   */
  function checkTypes(manifest: AppManifest) {
    const others = apps
      .list()
      .filter(({ app }) => app.id !== manifest.id)
      .flatMap(({ manifest: other }) => other.types);
    const conflicts = typeConflicts(manifest.types, others);
    if (conflicts.length) throw new HTTPException(409, { message: conflicts.join(' ') });
  }

  /**
   * The manifest to enroll: the one the app serves at its address, key included. A pasted one
   * must be that one; given the app's URL, the core reads it there (and it must name that URL).
   */
  async function review(request: EnrollmentRequest): Promise<EnrollmentReview> {
    let manifest: AppManifest;
    if ('url' in request) {
      const url = normalized(request.url);
      manifest = await appGateway.fetchManifest(url);
      if (manifest.url !== url) {
        throw new HTTPException(422, {
          message: `The app at ${url} says it lives at ${manifest.url}: open it there.`,
        });
      }
    } else {
      manifest = request.manifest;
    }
    if (manifest.id === ARTEMIS_APP_ID) {
      throw new HTTPException(409, { message: 'Artemis is part of the core.' });
    }
    if (isNativeClient(manifest.id)) {
      throw new HTTPException(409, { message: `A native client is enrolled as ${manifest.id}.` });
    }
    checkAddress(manifest);
    checkTypes(manifest);
    if ('manifest' in request) {
      const live = await appGateway.fetchManifest(manifest.url);
      if (!isDeepStrictEqual(live, manifest)) {
        throw new HTTPException(422, {
          message: `This manifest is not the one the app serves at ${manifest.url}: copy it again from the app.`,
        });
      }
    }
    return {
      manifest,
      warnings: warningsFor(manifest, apps.find(manifest.id) !== undefined),
    };
  }

  /** Puts a manifest in force; when what the app may ask for changed, its tokens go. */
  function applyManifest(registered: RegisteredApp, manifest: AppManifest): EnrolledApp {
    checkAddress(manifest);
    checkTypes(manifest);
    const updated = apps.replaceManifest(registered.app.id, manifest);
    if (!updated) throw new HTTPException(404, { message: 'App not found.' });
    if (!hasSamePermissions(registered.manifest, manifest)) {
      revokeClient(registered.app.id);
      consents.deletePermissionsOutside(registered.app.id, manifest.permissions);
    }
    appsChanged();
    return updated.app;
  }

  /**
   * The manifest an enrolled app sends at each start. What widens no trust applies at once;
   * the rest waits for an administrator. Its icon is copied again meanwhile, from the address in
   * force: the app's start isn't kept waiting for it.
   */
  function receiveManifest(appId: string, manifest: AppManifest) {
    applyReceivedManifest(appId, manifest);
    const url = apps.find(appId)?.app.url;
    if (url) void refreshIcon(appId, url);
  }

  function applyReceivedManifest(appId: string, manifest: AppManifest) {
    if (manifest.id !== appId) {
      throw new HTTPException(403, { message: 'An app sends its own manifest only.' });
    }
    const registered = getRegistered(appId);
    if (isDeepStrictEqual(manifest, registered.manifest)) {
      // Back to what is in force: a pending update is moot.
      if (registered.pendingManifest) apps.replacePendingManifest(appId, null);
      return;
    }
    if (widensTrust(registered.manifest, manifest)) {
      if (isDeepStrictEqual(manifest, registered.pendingManifest)) return;
      // Refused now rather than once approved: the app hears of it at its start.
      checkTypes(manifest);
      apps.replacePendingManifest(appId, manifest);
      recordActivity({
        level: 'warn',
        action: 'app:update-pending',
        appId,
        details: activityDetails(manifest),
      });
      return;
    }
    applyManifest(registered, manifest);
    recordActivity({ action: 'app:updated', appId, details: activityDetails(manifest) });
  }

  /** The row and what only it kept: consents. Its client is revoked already, or with it. */
  function purge(appId: string) {
    apps.delete(appId);
    consents.deleteByApp(appId);
  }

  /** Ends what a removed app holds, and tells it. */
  function ended(app: EnrolledApp) {
    revokeClient(app.id);
    appsChanged();
    securityEvents.deliver(app, SECURITY_EVENTS.appRevoked, app.id).catch((error: unknown) => {
      // It finds out at its next request to the core (`invalid_client`).
      logger.warn({ err: error, appId: app.id }, 'A removed app could not be told');
    });
  }

  return {
    list(): EnrolledApp[] {
      return apps.list().map(({ app }) => app);
    },

    find(appId: string): RegisteredApp | undefined {
      return apps.find(appId);
    },

    /**
     * The origins of the core and of the enrolled apps, once each: the pages that may frame the
     * bar, and that the core's pages may frame.
     */
    origins(): string[] {
      const urls = [coreUrl, ...apps.list().map(({ app }) => app.url)];
      return [...new Set(urls.map((url) => new URL(url).origin))];
    },

    review,

    /**
     * Enrolls the app of a pasted manifest, or the one served at a URL; enrolling an app id again
     * replaces its client.
     */
    async enroll(request: EnrollmentRequest, enrolledBy: string): Promise<EnrolledApp> {
      const { manifest } = await review(request);
      for (const id of apps.listRemovedAt(manifest.id, manifest.url)) purge(id);
      const replaced = apps.find(manifest.id);
      const { app } = apps.enroll(manifest, enrolledBy);
      if (replaced) {
        // Another client may be behind the same id (a new key, a new address): it asks again.
        revokeClient(app.id);
        consents.deleteByApp(app.id);
      }
      appsChanged();
      recordActivity({
        action: 'app:enrolled',
        accountId: enrolledBy,
        appId: app.id,
        details: activityDetails(manifest),
      });
      // The core shows its copy of the icon from now on: the app's own only while it has none.
      await refreshIcon(app.id, app.url);
      return apps.find(app.id)?.app ?? app;
    },

    receiveManifest,

    /** The words of the app's commands, as the manifest in force has them. */
    messagesOf(appId: string): AppManifest['messages'] {
      return apps.find(appId)?.manifest.messages;
    },

    /** Puts the pending manifest in force: accounts consent to what it adds at their next sign-in. */
    approveUpdate(appId: string, approvedBy: string): EnrolledApp {
      const registered = getRegistered(appId);
      const { pendingManifest } = registered;
      if (!pendingManifest) {
        throw new HTTPException(409, { message: 'This app has no pending update.' });
      }
      const app = applyManifest(registered, pendingManifest);
      recordActivity({
        action: 'app:update-approved',
        accountId: approvedBy,
        appId,
        details: activityDetails(pendingManifest),
      });
      return app;
    },

    /** Drops the pending manifest: the app keeps what it had (it sends it again at its next start). */
    declineUpdate(appId: string, declinedBy: string) {
      const { pendingManifest } = getRegistered(appId);
      if (!pendingManifest) {
        throw new HTTPException(409, { message: 'This app has no pending update.' });
      }
      apps.replacePendingManifest(appId, null);
      recordActivity({
        action: 'app:update-declined',
        accountId: declinedBy,
        appId,
        details: activityDetails(pendingManifest),
      });
    },

    /**
     * Puts the apps in the order of `appIds`, which must name every enrolled app once: an
     * order made from a stale list (an app enrolled or revoked meanwhile) is a 409.
     */
    reorder(appIds: string[], reorderedBy: string) {
      const enrolled = new Set(apps.list().map(({ app }) => app.id));
      const named = new Set(appIds);
      if (
        named.size !== appIds.length ||
        named.size !== enrolled.size ||
        !appIds.every((id) => enrolled.has(id))
      ) {
        throw new HTTPException(409, {
          message: 'The applications changed meanwhile: reload them, then try again.',
        });
      }
      apps.reorder(appIds);
      appsChanged();
      recordActivity({ action: 'app:reordered', accountId: reorderedBy });
    },

    /**
     * Removes an app, what it stored kept: its sessions and tokens end and it is told, but the
     * consents stay, so that `restore` brings it back as it was. `installation`: the core ran
     * it, and stops it.
     */
    remove(appId: string, removedBy: string, restores: { installation: boolean }) {
      const { app } = getRegistered(appId);
      apps.markRemoved(appId, restores, new Date());
      ended(app);
      recordActivity({
        action: 'app:revoked',
        accountId: removedBy,
        appId,
        details: { name: app.name, url: app.url, filesDeleted: false },
      });
    },

    /** Brings back an app just removed, and says what else its removal took. */
    restore(appId: string, restoredBy: string): { installation: boolean } {
      const removed = apps.findRemoved(appId);
      if (!removed || !restorable(removed.removedAt, new Date())) {
        throw new HTTPException(409, { message: "It can't be brought back any more." });
      }
      apps.unmarkRemoved(appId);
      appsChanged();
      recordActivity({
        action: 'app:restored',
        accountId: restoredBy,
        appId,
        details: { name: removed.app.name },
      });
      return removed.restores;
    },

    /** Whether the app was removed, and is still to be brought back. */
    isRemoved(appId: string): boolean {
      return apps.findRemoved(appId) !== undefined;
    },

    /** Forgets what was removed too long ago to come back. */
    purgeRemoved(now = new Date()) {
      for (const id of apps.listRemovedBefore(new Date(now.getTime() - REMOVAL_UNDO_MS))) {
        purge(id);
      }
    },

    /**
     * Revokes an app for good: its client, its consents and its tokens go; the app is told, and
     * its stored files go too when `deleteFiles`.
     */
    revoke(appId: string, revokedBy: string | null, deleteFiles: boolean) {
      const { app } = getRegistered(appId);
      purge(appId);
      if (deleteFiles) deleteAppFiles(appId);
      ended(app);
      // The app's name is gone with it: the event keeps what it was.
      recordActivity({
        action: 'app:revoked',
        accountId: revokedBy,
        appId,
        details: { name: app.name, url: app.url, filesDeleted: deleteFiles },
      });
    },
  };
}

export type AppService = ReturnType<typeof createAppService>;
