import { CORE_API_PATHS, NotificationInputSchema } from '@ismou-workspace/contracts';
import {
  NOTIFICATION_LIST_PATHS,
  NOTIFICATION_WEB_PATHS,
  type NotificationList,
  NotificationReadSchema,
  type PushKey,
  PushSubscriptionInputSchema,
} from '@ismou-workspace/core-contracts';
import { validate } from '@ismou-workspace/server-kit';
import { Hono } from 'hono';
import { createMiddleware } from 'hono/factory';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import type { RequireApp } from '../apps/require-app.middleware';
import type { BrowserSessionService } from '../sessions/browser-session.service';
import type { RequireAccount, RequireAccountEnv } from '../sessions/require-account.middleware';
import type { RequirePermissions } from '../sessions/require-permissions.middleware';
import type { NotificationService } from './notification.service';
import type { PushGateway } from './push.gateway';
import type { PushSubscriptionRepository } from './push-subscription.repository';

export interface NotificationRoutesOptions {
  notificationService: NotificationService;
  push: Pick<PushGateway, 'publicKey'>;
  subscriptions: PushSubscriptionRepository;
  browserSessions: Pick<BrowserSessionService, 'findId'>;
  requireApp: RequireApp;
  requireAccount: RequireAccount;
  requirePermissions: RequirePermissions;
  isNativeClient: (clientId: string) => boolean;
}

const RemovalQuerySchema = z.object({
  account: z.uuidv4(),
  tag: z.string().min(1).max(300),
});

/**
 * Apps post and take back their notifications as themselves; the account's own devices read
 * them; a browser subscribes to push with its session.
 */
export function createNotificationRoutes({
  notificationService,
  push,
  subscriptions,
  browserSessions,
  requireApp,
  requireAccount,
  requirePermissions,
  isNativeClient,
}: NotificationRoutesOptions) {
  /** Every app's notifications: for the core's pages and the phone, never an app's token. */
  const requireOwnDevice = createMiddleware<RequireAccountEnv>(async (context, next) => {
    const { appId } = context.get('caller');
    if (appId !== null && !isNativeClient(appId)) {
      throw new HTTPException(403, { message: 'Notifications are read on your devices.' });
    }
    context.header('Cache-Control', 'no-store');
    await next();
  });

  /** The id of the browser session asking. */
  const sessionOf = (token: string) => {
    const id = browserSessions.findId(token);
    if (!id) throw new HTTPException(401, { message: 'Sign in required.' });
    return id;
  };

  return new Hono()
    .post(
      CORE_API_PATHS.notifications,
      requireApp,
      validate('json', NotificationInputSchema),
      async (context) => {
        await notificationService.create(context.get('app').id, context.req.valid('json'));
        return context.body(null, 202);
      },
    )
    .delete(
      CORE_API_PATHS.notifications,
      requireApp,
      validate('query', RemovalQuerySchema),
      (context) => {
        const { account, tag } = context.req.valid('query');
        notificationService.remove(context.get('app').id, account, tag);
        return context.body(null, 204);
      },
    )
    .get(NOTIFICATION_LIST_PATHS.list, requireAccount(), requireOwnDevice, (context) => {
      const notifications = notificationService.list(context.get('current').account.id);
      return context.json({ notifications } satisfies NotificationList);
    })
    .post(
      NOTIFICATION_LIST_PATHS.read,
      requireAccount(),
      requireOwnDevice,
      validate('json', NotificationReadSchema),
      (context) => {
        notificationService.markRead(
          context.get('current').account.id,
          context.req.valid('json').ids,
        );
        return context.body(null, 204);
      },
    )
    .get(NOTIFICATION_WEB_PATHS.key, requirePermissions(), (context) => {
      context.header('Cache-Control', 'no-store');
      return context.json({ key: push.publicKey() } satisfies PushKey);
    })
    .put(
      NOTIFICATION_WEB_PATHS.subscription,
      requirePermissions(),
      validate('json', PushSubscriptionInputSchema),
      (context) => {
        subscriptions.put(
          sessionOf(context.get('sessionToken')),
          context.get('current').account.id,
          context.req.valid('json'),
        );
        return context.body(null, 204);
      },
    )
    .delete(NOTIFICATION_WEB_PATHS.subscription, requirePermissions(), (context) => {
      subscriptions.deleteBySession(sessionOf(context.get('sessionToken')));
      return context.body(null, 204);
    });
}
