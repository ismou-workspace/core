import { isDeepStrictEqual } from 'node:util';
import {
  type AppManifest,
  InvalidAppUrlError,
  isAnyTypePermission,
  isLoopbackUrl,
  isTypePermission,
  isWithinAppUrl,
  normalizeAppUrl,
  parseTypePermission,
  READ_PERMISSION,
  SECURITY_EVENTS,
} from '@ismou-workspace/contracts';
import {
  type EnrolledApp,
  type EnrollmentRequest,
  type EnrollmentReview,
  type EnrollmentWarningCode,
  INSTALLED_APPS_PATH,
} from '@ismou-workspace/core-contracts';
import type { Logger } from '@ismou-workspace/server-kit';
import { HTTPException } from 'hono/http-exception';
import type { RecordActivity } from '../activity/activity-log.service';
import type { AppConsentRepository } from '../consents/app-consent.repository';
import { bringsNewTypes, typeConflicts } from '../entity-types/entity-type.service';
import type { AppGateway } from './app.gateway';
import type { AppRepository, RegisteredApp } from './app.repository';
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
 * Whether `next` offers itself as the assistant, or another page of it, where `current` didn't:
 * every app would start framing that page, telling it what people see. Ceasing to offer it
 * narrows trust.
 */
const assistsMore = (current: AppManifest, next: AppManifest) =>
  next.assistant !== undefined && !isDeepStrictEqual(next.assistant, current.assistant);

/** Whether moving from `current` to `next` asks for more trust: an administrator decides then. */
function widensTrust(current: AppManifest, next: AppManifest): boolean {
  return (
    next.url !== current.url ||
    !isSubsetOf(next.permissions, current.permissions) ||
    bringsNewTypes(current.types, next.types) ||
    providesMore(current, next) ||
    supportsMore(current, next) ||
    handlesMore(current, next) ||
    assistsMore(current, next)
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

function warningsFor(
  manifest: AppManifest,
  replaced: boolean,
  coreUrl: string,
): EnrollmentWarningCode[] {
  const warnings: EnrollmentWarningCode[] = [];
  if (new URL(manifest.url).origin === new URL(coreUrl).origin) warnings.push('shares_core_origin');
  if (new URL(manifest.url).protocol !== 'https:' && !isLoopbackUrl(manifest.url)) {
    warnings.push('insecure_transport');
  }
  if (replaced) warnings.push('replaces_enrolled_app');
  if (manifest.permissions.some(isSensitive)) warnings.push('sensitive_permissions');
  if (manifest.permissions.some(isAnyTypePermission)) warnings.push('any_type_permissions');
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
  assistant: manifest.assistant !== undefined,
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
   * The URL must be normalized, and hold no other app nor lie within one: one address, one app.
   * On the core's origin, an app lives at `/apps/<its id>` only (where the core serves the apps
   * it runs, from the marketplace): the core's own pages and API stay its own.
   */
  function checkAddress(manifest: AppManifest) {
    const url = normalized(manifest.url);
    if (url !== manifest.url) {
      throw new HTTPException(400, { message: `The app URL must be written ${url}.` });
    }
    const core = new URL(coreUrl);
    if (
      new URL(url).origin === core.origin &&
      url !== `${core.origin}${INSTALLED_APPS_PATH}/${manifest.id}`
    ) {
      throw new HTTPException(400, {
        message: `On the core's address, the app must live at ${core.origin}${INSTALLED_APPS_PATH}/${manifest.id}.`,
      });
    }
    const overlapping = apps
      .list()
      .find(
        ({ app }) =>
          app.id !== manifest.id && (isWithinAppUrl(url, app.url) || isWithinAppUrl(app.url, url)),
      );
    if (overlapping) {
      throw new HTTPException(409, {
        message: `Another app (${overlapping.app.name}) is enrolled at ${overlapping.app.url}.`,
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
      warnings: warningsFor(manifest, apps.find(manifest.id) !== undefined, coreUrl),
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

  return {
    list(): EnrolledApp[] {
      return apps.list().map(({ app }) => app);
    },

    find(appId: string): RegisteredApp | undefined {
      return apps.find(appId);
    },

    /**
     * The origins of the core and of the enrolled apps, once each: the pages that may frame an
     * app's embeddable pages (the assistant's, see docs/architecture/assistant.md in the SDK).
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

    /**
     * Moves an app the core runs to `url`, its address once the core's addressing changed (an
     * administrator switched it): its address changes at once, consents kept. The manifest it
     * serves there then counts as the one it sends at its start: what else it adds waits.
     */
    async relocate(appId: string, url: string, movedBy: string | null) {
      const registered = getRegistered(appId);
      const live = await appGateway.fetchManifest(url);
      if (live.id !== appId || live.url !== url) {
        throw new HTTPException(422, {
          message: `The app at ${url} is not ${registered.app.name} living there.`,
        });
      }
      if (registered.manifest.url !== url) {
        const moved = { ...registered.manifest, url };
        applyManifest(registered, moved);
        recordActivity({
          action: 'app:updated',
          accountId: movedBy,
          appId,
          details: activityDetails(moved),
        });
      }
      receiveManifest(appId, live);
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
     * Revokes an app: its client, its consents and its tokens go; the
     * app is told, and its stored files go too when `deleteFiles`.
     */
    revoke(appId: string, revokedBy: string, deleteFiles: boolean) {
      const { app } = getRegistered(appId);
      apps.delete(appId);
      revokeClient(appId);
      consents.deleteByApp(appId);
      if (deleteFiles) deleteAppFiles(appId);
      appsChanged();
      securityEvents.deliver(app, SECURITY_EVENTS.appRevoked, appId).catch((error: unknown) => {
        // It finds out at its next request to the core (`invalid_client`).
        logger.warn({ err: error, appId }, 'A revoked app could not be told');
      });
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
