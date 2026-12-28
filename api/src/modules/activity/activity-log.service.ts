import {
  type Account,
  type ActivityAction,
  type ActivityDetails,
  type ActivityLevel,
  type ActivityReport,
  activityNamespace,
  isCoreActivityNamespace,
} from '@ismou-workspace/contracts';
import {
  ACTIVITY_CORE_APP_ID,
  ACTIVITY_PAGE_SIZE,
  type ActivityApp,
  type ActivityEvent,
  type ActivityEventPage,
  type ActivityEventQuery,
  activityLevelsFrom,
  type EnrolledApp,
} from '@ismou-workspace/core-contracts';
import type { Logger } from '@ismou-workspace/server-kit';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import type {
  ActivityEventRepository,
  ActivityPosition,
  ActivityRecord,
} from './activity-event.repository';

/** Events older than this are purged. */
export const ACTIVITY_EVENT_TTL_MS = 90 * 24 * 60 * 60 * 1000;
/** How often the purge runs while the server is up (it also runs at startup). */
export const ACTIVITY_PURGE_INTERVAL_MS = 24 * 60 * 60 * 1000;

/** An event of the core itself, recorded where it happens. */
export interface CoreActivityEntry {
  action: ActivityAction;
  /** Defaults to `info`. */
  level?: ActivityLevel;
  /** The account that acted (or tried to). */
  accountId?: string | null;
  /** The app concerned, for `app:*` events. Otherwise the event belongs to the core. */
  appId?: string | null;
  /** The app that acted for the account (`artemis`); `null`: the account itself. */
  viaAppId?: string | null;
  details?: ActivityDetails;
}

/** What services are given to record their events. */
export type RecordActivity = (entry: CoreActivityEntry) => void;

export interface ActivityLogOptions {
  events: ActivityEventRepository;
  /** Resolves the accounts of a page (deleted ones are simply missing). */
  findAccounts: (ids: readonly string[]) => Account[];
  /** Resolves the apps of a page (revoked ones are simply missing). */
  listApps: () => Pick<EnrolledApp, 'id' | 'name' | 'iconUrl'>[];
  logger: Logger;
  now?: () => Date;
}

const CursorSchema = z.tuple([z.number().int().nonnegative(), z.string().min(1)]);

function encodeCursor({ occurredAt, id }: ActivityPosition): string {
  return Buffer.from(JSON.stringify([occurredAt.getTime(), id])).toString('base64url');
}

function decodeCursor(cursor: string): ActivityPosition {
  try {
    const [time, id] = CursorSchema.parse(JSON.parse(Buffer.from(cursor, 'base64url').toString()));
    return { occurredAt: new Date(time), id };
  } catch {
    throw new HTTPException(400, { message: 'Invalid cursor.' });
  }
}

/**
 * The namespaces an app reports in: those of the entity types it provides (`calendar` for
 * `calendar.event`), except the core's own.
 */
export function appActivityNamespaces(app: Pick<EnrolledApp, 'provides'>): string[] {
  return [
    ...new Set(
      Object.keys(app.provides)
        .map((typeId) => typeId.slice(0, typeId.indexOf('.')))
        .filter((namespace) => !isCoreActivityNamespace(namespace)),
    ),
  ];
}

/**
 * The activity log: who did what, from which app. Recording never breaks the action being
 * recorded: a failure is logged and swallowed.
 */
export function createActivityLog({
  events,
  findAccounts,
  listApps,
  logger,
  now = () => new Date(),
}: ActivityLogOptions) {
  function toActivityApp(app: Pick<EnrolledApp, 'id' | 'name' | 'iconUrl'>): ActivityApp {
    return { id: app.id, name: app.name, iconUrl: app.iconUrl };
  }

  function resolve(records: ActivityRecord[]): ActivityEvent[] {
    const accountIds = [
      ...new Set(records.flatMap(({ accountId }) => (accountId ? [accountId] : []))),
    ];
    const accounts = new Map(findAccounts(accountIds).map((account) => [account.id, account]));
    const apps = new Map(listApps().map((app) => [app.id, toActivityApp(app)]));
    return records.map((record) => ({
      id: record.id,
      occurredAt: record.occurredAt.toISOString(),
      level: record.level,
      action: record.action,
      details: record.details,
      accountId: record.accountId,
      account: (record.accountId && accounts.get(record.accountId)) || null,
      appId: record.appId,
      app: (record.appId && apps.get(record.appId)) || null,
      viaAppId: record.viaAppId,
      via: (record.viaAppId && apps.get(record.viaAppId)) || null,
    }));
  }

  function purgeExpired(): number {
    const deleted = events.deleteOlderThan(new Date(now().getTime() - ACTIVITY_EVENT_TTL_MS));
    if (deleted > 0) logger.info({ deleted }, 'Purged expired activity events');
    return deleted;
  }

  return {
    /** Records an event of the core. Never throws. */
    record({
      action,
      level = 'info',
      accountId = null,
      appId = null,
      viaAppId = null,
      details = {},
    }: CoreActivityEntry) {
      try {
        events.create({
          occurredAt: now(),
          level,
          action,
          accountId,
          appId,
          viaAppId,
          details,
        });
      } catch (error) {
        logger.error({ err: error, action }, 'Could not record an activity event');
      }
    },

    /** Records an event an app reported about itself, in one of its own namespaces. */
    report(app: EnrolledApp, { level, action, accountId, viaAppId, details }: ActivityReport) {
      const namespace = activityNamespace(action);
      if (!appActivityNamespaces(app).includes(namespace)) {
        throw new HTTPException(403, {
          message: `This app may not report "${namespace}" events.`,
        });
      }
      if (viaAppId !== undefined && !listApps().some(({ id }) => id === viaAppId)) {
        throw new HTTPException(400, { message: `No app "${viaAppId}" acts on this platform.` });
      }
      events.create({
        occurredAt: now(),
        level,
        action,
        accountId: accountId ?? null,
        viaAppId: viaAppId ?? null,
        appId: app.id,
        details: details ?? {},
      });
    },

    list(query: ActivityEventQuery): ActivityEventPage {
      const records = events.list(
        {
          accountId: query.accountId,
          appId: query.appId === ACTIVITY_CORE_APP_ID ? null : query.appId,
          levels: query.level && activityLevelsFrom(query.level),
          viaAppId: query.viaAppId,
          action: query.action,
          from: query.from ? new Date(query.from) : undefined,
          to: query.to ? new Date(query.to) : undefined,
          before: query.cursor ? decodeCursor(query.cursor) : undefined,
        },
        // One more than a page tells whether another page follows.
        ACTIVITY_PAGE_SIZE + 1,
      );
      const page = records.slice(0, ACTIVITY_PAGE_SIZE);
      const last = page.at(-1);
      return {
        events: resolve(page),
        nextCursor: records.length > ACTIVITY_PAGE_SIZE && last ? encodeCursor(last) : null,
      };
    },

    purgeExpired,

    /** Purges now, then daily, without keeping the process alive. Returns the stop function. */
    scheduleRetention(): () => void {
      const purge = () => {
        try {
          purgeExpired();
        } catch (error) {
          logger.error({ err: error }, 'Could not purge expired activity events');
        }
      };
      purge();
      const timer = setInterval(purge, ACTIVITY_PURGE_INTERVAL_MS);
      timer.unref();
      return () => clearInterval(timer);
    },
  };
}

export type ActivityLog = ReturnType<typeof createActivityLog>;
