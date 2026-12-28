import {
  appEndpoint,
  CHANGE_EVENTS,
  type Locale,
  type NotificationInput,
  NotificationInputSchema,
  type NotificationNotice,
} from '@ismou-workspace/contracts';
import type { NotificationList } from '@ismou-workspace/core-contracts';
import { CORE_SETTINGS_APP_ID } from '@ismou-workspace/core-contracts';
import type { Logger } from '@ismou-workspace/server-kit';
import { HTTPException } from 'hono/http-exception';
import type { AccountService } from '../accounts/account.service';
import type { AppService } from '../apps/app.service';
import { ARTEMIS_APP_ID } from '../artemis/platform';
import type { ChangeHub } from '../changes/change-hub.service';
import type { AppConsentRepository } from '../consents/app-consent.repository';
import type { EntitySharingService } from '../entities/entity-sharing.service';
import { ANDROID_CLIENT_ID } from '../native-clients/native-client.service';
import type { NotificationRecord, NotificationRepository } from './notification.repository';
import type { PushGateway } from './push.gateway';
import type { PushSubscriptionRepository } from './push-subscription.repository';

/** How many notifications an app may post to one account in a minute. */
export const NOTIFICATIONS_PER_MINUTE = 60;
/** How long a notification is kept. */
export const NOTIFICATION_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
const PURGE_EVERY_MS = 24 * 60 * 60 * 1000;
const LISTED = 50;

export interface NotificationServiceOptions {
  notifications: NotificationRepository;
  subscriptions: PushSubscriptionRepository;
  push: PushGateway;
  appService: Pick<AppService, 'find' | 'list'>;
  accountService: Pick<AccountService, 'findPreferences'>;
  consents: Pick<AppConsentRepository, 'exists'>;
  sharing: Pick<EntitySharingService, 'canRead'>;
  hub: Pick<ChangeHub, 'publish'>;
  /** The core, as what it tells itself is signed. */
  core: { name: string; url: string; iconUrl: string };
  /** Artemis, as what it tells is signed. */
  artemis: { name: string; url: string; iconUrl: string };
  logger: Logger;
  now?: () => Date;
}

/**
 * What apps tell accounts: kept a while, shown on open pages, and pushed to the account's
 * browsers as far as its level asks.
 */
export function createNotificationService({
  notifications,
  subscriptions,
  push,
  appService,
  accountService,
  consents,
  sharing,
  hub,
  core,
  artemis,
  logger,
  now = () => new Date(),
}: NotificationServiceOptions) {
  /** By app and account: what it may still post, refilled over the minute. */
  const buckets = new Map<string, { tokens: number; at: number }>();

  function admit(appId: string, accountId: string) {
    const key = `${appId}:${accountId}`;
    const at = now().getTime();
    const bucket = buckets.get(key) ?? { tokens: NOTIFICATIONS_PER_MINUTE, at };
    const tokens = Math.min(
      NOTIFICATIONS_PER_MINUTE,
      bucket.tokens + ((at - bucket.at) * NOTIFICATIONS_PER_MINUTE) / 60_000,
    );
    if (tokens < 1) throw new HTTPException(429, { message: 'Too many notifications.' });
    buckets.set(key, { tokens: tokens - 1, at });
  }

  const urlOf = (app: { url: string }, path: string | null) => appEndpoint(app.url, path ?? '/');

  /** The levels of notification an account's level lets reach it. */
  function levelsFor(accountId: string): NotificationRecord['level'][] {
    const level = accountService.findPreferences(accountId)?.notifications ?? 'none';
    if (level === 'none') return [];
    return level === 'all' ? ['important', 'normal'] : ['important'];
  }

  /** Sends it to the account's browsers; those gone are forgotten. Never throws. */
  async function pushTo(record: NotificationRecord, url: string, iconUrl: string) {
    if (!levelsFor(record.accountId).includes(record.level)) return;
    const message = { title: record.title, body: record.body, url, tag: record.tag, iconUrl };
    await Promise.all(
      subscriptions.listForAccount(record.accountId, now()).map(async (subscription) => {
        try {
          const outcome = await push.send(
            subscription,
            message,
            record.level === 'important' ? 'high' : 'normal',
          );
          if (outcome === 'gone') subscriptions.delete(subscription.id);
          if (outcome === 'failed') logger.warn({ appId: record.appId }, 'A push was refused');
        } catch (error) {
          logger.warn({ errorName: (error as Error).name }, 'A push could not be sent');
        }
      }),
    );
  }

  /** Keeps it, shows it on open pages and pushes it, in the account's language. */
  function deliver(
    app: { id: string; name: string; url: string; iconUrl: string },
    { accountId, level, messages, path, tag }: Omit<NotificationInput, 'entity'>,
  ) {
    // The schema's type names English only; every locale holds the same words.
    const written: Partial<Record<Locale, typeof messages.en>> = messages;
    const locale = accountService.findPreferences(accountId)?.locale ?? 'en';
    const text = written[locale] ?? messages.en;
    const record = notifications.put({
      accountId,
      appId: app.id,
      level,
      title: text.title,
      body: text.body,
      path: path ?? null,
      tag: tag ?? null,
      createdAt: now(),
    });
    const url = urlOf(app, record.path);
    const notice: NotificationNotice = {
      id: record.id,
      appId: app.id,
      appName: app.name,
      iconUrl: app.iconUrl,
      level,
      title: record.title,
      body: record.body,
      url,
      createdAt: record.createdAt.toISOString(),
    };
    // The app's own pages, the core's (which stream as Artemis) and the Android apps.
    hub.publish(
      { accountIds: new Set([accountId]), appId: [app.id, ARTEMIS_APP_ID, ANDROID_CLIENT_ID] },
      CHANGE_EVENTS.notification,
      notice,
    );
    // Whoever told is not kept waiting for push services.
    void pushTo(record, url, app.iconUrl);
  }

  return {
    /**
     * Keeps the app's notification for the account, shows and pushes it. A 404 when the account
     * never allowed the app, or can no longer read what it is about: nothing is kept then.
     */
    async create(appId: string, input: NotificationInput): Promise<void> {
      const { accountId, level, messages, path, tag, entity } =
        NotificationInputSchema.parse(input);
      const app = appService.find(appId)?.app;
      const known = accountService.findPreferences(accountId);
      if (!app || !known || !consents.exists(accountId, appId)) {
        throw new HTTPException(404, { message: 'No such account.' });
      }
      admit(appId, accountId);
      if (entity && !(entity.providerId === appId && (await sharing.canRead(accountId, entity)))) {
        throw new HTTPException(404, { message: 'Not found.' });
      }
      deliver(app, { accountId, level, messages, path, tag });
    },

    /** What the core itself tells an account (a backup that failed). */
    fromCore(input: Omit<NotificationInput, 'entity'>) {
      deliver({ id: CORE_SETTINGS_APP_ID, ...core }, input);
    },

    /** What Artemis, part of the core, tells an account. */
    fromArtemis(input: Omit<NotificationInput, 'entity'>) {
      deliver({ id: ARTEMIS_APP_ID, ...artemis }, input);
    },

    /** What was told under `tag` was seen where it leads. */
    seenByArtemis(accountId: string, tag: string) {
      notifications.markTagRead(accountId, ARTEMIS_APP_ID, tag, now());
    },

    /** The account's latest, as far as its level asks; those of apps gone are left out. */
    list(accountId: string): NotificationList['notifications'] {
      const apps = new Map<string, { name: string; url: string }>(
        appService.list().map((app) => [app.id, app]),
      );
      apps.set(CORE_SETTINGS_APP_ID, core);
      apps.set(ARTEMIS_APP_ID, artemis);
      return notifications
        .list(accountId, levelsFor(accountId), LISTED)
        .flatMap(({ id, appId, level, title, body, path, tag, createdAt, readAt }) => {
          const app = apps.get(appId);
          return app
            ? [
                {
                  id,
                  app: { id: appId, name: app.name },
                  level,
                  title,
                  body,
                  url: urlOf(app, path),
                  tag,
                  createdAt: createdAt.toISOString(),
                  readAt: readAt?.toISOString() ?? null,
                },
              ]
            : [];
        });
    },

    markRead(accountId: string, ids: readonly string[]) {
      notifications.markRead(accountId, ids, now());
    },

    /** The app takes one of its own back (what it told of is done, or gone). */
    remove(appId: string, accountId: string, tag: string) {
      notifications.deleteTag(accountId, appId, tag);
    },

    /** Purges now, then daily, without keeping the process alive. */
    scheduleRetention() {
      const purge = () =>
        notifications.deleteBefore(new Date(now().getTime() - NOTIFICATION_RETENTION_MS));
      purge();
      setInterval(purge, PURGE_EVERY_MS).unref();
    },
  };
}

export type NotificationService = ReturnType<typeof createNotificationService>;
