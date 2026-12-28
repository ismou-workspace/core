import { AppIdSchema, NOTIFICATION_IMPORTANCES } from '@ismou-workspace/contracts';
import { z } from 'zod';

/* The account's notifications as the core's own pages and the phone read them. */

export const NOTIFICATION_WEB_PATHS = {
  /** GET → `PushKey`: the VAPID public key a browser subscribes with. */
  key: '/api/push/key',
  /** PUT `PushSubscriptionInput` → 204; DELETE → 204. This browser's session. */
  subscription: '/api/push/subscription',
} as const;

export const PushKeySchema = z.object({ key: z.string() });
export type PushKey = z.infer<typeof PushKeySchema>;

export const PushSubscriptionInputSchema = z.object({
  endpoint: z.url({ protocol: /^https$/ }).max(2000),
  keys: z.object({ p256dh: z.string().max(200), auth: z.string().max(100) }),
});
export type PushSubscriptionInput = z.infer<typeof PushSubscriptionInputSchema>;

/** The phone reads these: what the account's level refuses isn't in the answer. */
export const NOTIFICATION_LIST_PATHS = {
  /** GET → `NotificationList`, the last 50. */
  list: '/api/notifications',
  /** POST `NotificationRead` → 204. */
  read: '/api/notifications/read',
} as const;

export const NotificationListSchema = z.object({
  notifications: z
    .array(
      z.object({
        id: z.string(),
        app: z.object({ id: AppIdSchema, name: z.string() }),
        level: z.enum(NOTIFICATION_IMPORTANCES),
        title: z.string(),
        body: z.string(),
        url: z.url(),
        tag: z.string().nullable(),
        createdAt: z.iso.datetime(),
        readAt: z.iso.datetime().nullable(),
      }),
    )
    .max(50),
});
export type NotificationList = z.infer<typeof NotificationListSchema>;

export const NotificationReadSchema = z.object({
  ids: z.array(z.string().min(1)).min(1).max(50),
});
export type NotificationRead = z.infer<typeof NotificationReadSchema>;
