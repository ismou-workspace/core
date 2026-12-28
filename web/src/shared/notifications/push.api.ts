import {
  NOTIFICATION_WEB_PATHS,
  PushKeySchema,
  type PushSubscriptionInput,
} from '@ismou-workspace/core-contracts';
import { fetchJson, fetchNoContent } from '@ismou-workspace/web-kit';

export const fetchPushKey = () => fetchJson(NOTIFICATION_WEB_PATHS.key, PushKeySchema);

/** Ties this browser's push address to its session. */
export const savePushSubscription = (subscription: PushSubscriptionInput) =>
  fetchNoContent(NOTIFICATION_WEB_PATHS.subscription, { method: 'PUT', body: subscription });
