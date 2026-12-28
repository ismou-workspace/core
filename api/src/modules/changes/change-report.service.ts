import {
  CHANGE_EVENTS,
  type ChangeReport,
  type EntityChange,
  type EntityChangeReport,
  type EntityNotice,
  type EntityPointer,
  type EntityRef,
  READ_PERMISSION,
  type TopicChangeReport,
  typePermission,
} from '@ismou-workspace/contracts';
import type { EnrolledApp } from '@ismou-workspace/core-contracts';
import type { AppConsentRepository } from '../consents/app-consent.repository';
import { inheritedPermissions } from '../entities/entity-access.service';
import type { EntityShareRepository } from '../entities/entity-share.repository';
import { type EntityTypeService, typeLineageOf } from '../entity-types/entity-type.service';
import type { ChangeHub } from './change-hub.service';

/** What one app may report: this many changes a second, a burst of up to `burst` at once. */
export const CHANGE_REPORT_RATE = { perSecond: 200, burst: 2000 } as const;

export interface ChangeReportServiceOptions {
  hub: Pick<ChangeHub, 'publish'>;
  entityTypes: Pick<EntityTypeService, 'byId'>;
  consents: Pick<AppConsentRepository, 'findPermissions'>;
  shares: Pick<EntityShareRepository, 'listForEntities' | 'listForOwnerTypes'>;
  now?: () => number;
}

/**
 * Who hears of a change (see docs/architecture/live-updates.md in the SDK): what an app reports
 * is checked against what it provides and what the owner allowed it, and goes to the owner and
 * to whoever holds a share on the entity or above it. The core's own changes (shares, apps,
 * accounts) are told here too.
 */
export function createChangeReportService({
  hub,
  entityTypes,
  consents,
  shares,
  now = () => Date.now(),
}: ChangeReportServiceOptions) {
  const buckets = new Map<string, { tokens: number; at: number }>();

  /**
   * Takes `count` changes from the app's allowance: `0`, or the seconds to wait until it has that
   * many when it has not.
   */
  function waitForRate(appId: string, count: number): number {
    const at = now();
    const bucket = buckets.get(appId) ?? { tokens: CHANGE_REPORT_RATE.burst, at };
    const tokens = Math.min(
      CHANGE_REPORT_RATE.burst,
      bucket.tokens + ((at - bucket.at) / 1000) * CHANGE_REPORT_RATE.perSecond,
    );
    const allowed = tokens >= count;
    buckets.set(appId, { tokens: allowed ? tokens - count : tokens, at });
    return allowed ? 0 : Math.ceil((count - tokens) / CHANGE_REPORT_RATE.perSecond);
  }

  function publishEntity(
    entity: Omit<EntityRef, 'id'> & { id: string | null },
    change: EntityChange,
    accountIds: ReadonlySet<string>,
  ) {
    const notice: EntityNotice = { ...entity, change };
    hub.publish(
      { accountIds, permission: typePermission(entity.type, READ_PERMISSION) },
      CHANGE_EVENTS.entity,
      notice,
    );
  }

  function reportEntity(app: EnrolledApp, change: EntityChangeReport) {
    const types = entityTypes.byId();
    const type = types.get(change.type);
    if (!type || !app.provides[type.id]) return;
    const read = typePermission(type.id, READ_PERMISSION);
    // A provider reaches no one whose owner never allowed it to serve the type.
    if (!(consents.findPermissions(change.ownerId, app.id) as string[]).includes(read)) return;
    // Ancestors are of the types the type lives in (a folder's own type, for folders in folders).
    const parentTypes = new Set(typeLineageOf(types, type).flatMap((known) => known.parent ?? []));
    if (change.ancestors.some((ancestor) => !parentTypes.has(ancestor.type))) return;

    const pointers: EntityPointer[] = [...change.ancestors];
    if (change.id !== null) pointers.push({ type: type.id, id: change.id });
    const accountIds = new Set([change.ownerId]);
    for (const share of shares.listForEntities(app.id, change.ownerId, pointers)) {
      const sharedType = types.get(share.entity.type);
      const reads =
        sharedType &&
        inheritedPermissions(type, sharedType, share.permissions).includes(READ_PERMISSION);
      if (reads) accountIds.add(share.accountId);
    }
    // Some entities, unnamed (a calendar's events deleted with it): whoever holds a share on one
    // of the owner's entities of the type, or of a type living in it, may be among them.
    if (change.id === null) {
      const within = [...types.values()]
        .filter((known) => typeLineageOf(types, known).some((lineage) => lineage.id === type.id))
        .map((known) => known.id);
      for (const share of shares.listForOwnerTypes(app.id, change.ownerId, within)) {
        if (share.permissions.includes(READ_PERMISSION)) accountIds.add(share.accountId);
      }
    }
    publishEntity(
      { type: type.id, providerId: app.id, ownerId: change.ownerId, id: change.id },
      change.change,
      accountIds,
    );
  }

  /** To the app's own streams of the account, if it allowed the app, or of every account. */
  function reportTopic(app: EnrolledApp, { accountId, topic }: TopicChangeReport) {
    if (accountId !== null && !consents.findPermissions(accountId, app.id).length) return;
    hub.publish(
      { ...(accountId !== null && { accountIds: new Set([accountId]) }), appId: app.id },
      CHANGE_EVENTS.topic,
      { topic },
    );
  }

  return {
    /**
     * Tells what an app reported to whoever may hear it; what it may not report is dropped
     * silently. Past the app's rate, nothing is told: it tries again in `retryAfter` seconds.
     */
    report(app: EnrolledApp, { changes }: ChangeReport): { retryAfter: number } | undefined {
      const retryAfter = waitForRate(app.id, changes.length);
      if (retryAfter) return { retryAfter };
      for (const change of changes) {
        if (change.kind === 'entity') reportEntity(app, change);
        else reportTopic(app, change);
      }
      return undefined;
    },

    /** A share was given, changed or taken: its account and the owner see it at once. */
    shareChanged(entity: EntityRef, accountId: string) {
      publishEntity(entity, 'access', new Set([entity.ownerId, accountId]));
    },

    /** The apps changed (enrolled, updated, revoked, reordered): every page reads them again. */
    appsChanged() {
      hub.publish({}, CHANGE_EVENTS.platform, { scope: 'apps' });
    },

    /** An account changed (its profile, its preferences): its pages read it again. */
    accountChanged(accountId: string) {
      hub.publish({ accountIds: new Set([accountId]) }, CHANGE_EVENTS.platform, {
        scope: 'account',
      });
    },
  };
}

export type ChangeReportService = ReturnType<typeof createChangeReportService>;
