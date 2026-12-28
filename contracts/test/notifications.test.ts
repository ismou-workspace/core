import { describe, expect, it } from 'vitest';
import {
  NotificationListSchema,
  NotificationReadSchema,
  PushSubscriptionInputSchema,
} from '../src/notifications.ts';

describe('push subscription', () => {
  const keys = { p256dh: 'key', auth: 'secret' };

  it('takes an https endpoint only', () => {
    const endpoint = 'https://push.example.com/abc';
    expect(PushSubscriptionInputSchema.safeParse({ endpoint, keys }).success).toBe(true);
    for (const refused of ['http://push.example.com/abc', 'file:///etc/passwd']) {
      expect(PushSubscriptionInputSchema.safeParse({ endpoint: refused, keys }).success).toBe(
        false,
      );
    }
  });
});

describe('notifications', () => {
  it('are read fifty at most at once', () => {
    expect(NotificationReadSchema.safeParse({ ids: [] }).success).toBe(false);
    expect(NotificationReadSchema.safeParse({ ids: Array(51).fill('a') }).success).toBe(false);
    expect(NotificationListSchema.safeParse({ notifications: [] }).success).toBe(true);
  });
});
