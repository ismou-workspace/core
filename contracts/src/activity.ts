import {
  ACTIVITY_LEVELS,
  AccountSchema,
  ActivityActionSchema,
  type ActivityLevel,
  ActivityLevelSchema,
} from '@ismou-workspace/contracts';
import { z } from 'zod';

/* The activity log as administrators read it (the platform's `ActivityReport` is how apps write to it). */

/** `level` itself and every more severe level (a `level` filter is a minimum). */
export function activityLevelsFrom(level: ActivityLevel): ActivityLevel[] {
  return ACTIVITY_LEVELS.slice(ACTIVITY_LEVELS.indexOf(level));
}

/** The app an event came from, for display. */
export const ActivityAppSchema = z.object({
  id: z.string(),
  name: z.string(),
  iconUrl: z.url(),
});

export type ActivityApp = z.infer<typeof ActivityAppSchema>;

/**
 * One event, with its account and app resolved for display. Ids are kept after a deletion:
 * `accountId` (or `appId`) set with `account` (or `app`) `null` means it no longer exists.
 */
export const ActivityEventSchema = z.object({
  id: z.uuidv4(),
  occurredAt: z.iso.datetime(),
  level: ActivityLevelSchema,
  action: z.string(),
  details: z.record(z.string(), z.json()),
  accountId: z.string().nullable(),
  account: AccountSchema.nullable(),
  /** `null`: the core itself. */
  appId: z.string().nullable(),
  app: ActivityAppSchema.nullable(),
  /** The app that acted for the account (`artemis`); `null`: the account itself. */
  viaAppId: z.string().nullable(),
  via: ActivityAppSchema.nullable(),
});

export type ActivityEvent = z.infer<typeof ActivityEventSchema>;

/** Newest first. `nextCursor` fetches the older events, `null` at the end. */
export const ActivityEventPageSchema = z.object({
  events: z.array(ActivityEventSchema),
  nextCursor: z.string().nullable(),
});

export type ActivityEventPage = z.infer<typeof ActivityEventPageSchema>;

export const ACTIVITY_PAGE_SIZE = 50;

/** `appId` value selecting the events of the core itself. */
export const ACTIVITY_CORE_APP_ID = 'core';

/** Query string of `GET ACTIVITY_LOG_API_PATHS.events`. Every filter is optional. */
export const ActivityEventQuerySchema = z.object({
  accountId: z.uuidv4().optional(),
  /** An enrolled app's id, or `ACTIVITY_CORE_APP_ID`. */
  appId: z.string().min(1).max(64).optional(),
  /** Who acted for the account: `artemis`, or an enrolled app's id. */
  viaAppId: z.string().min(1).max(64).optional(),
  /** Minimum level: `warn` returns warnings and errors. */
  level: ActivityLevelSchema.optional(),
  action: ActivityActionSchema.optional(),
  /** Inclusive bounds. */
  from: z.iso.datetime({ offset: true }).optional(),
  to: z.iso.datetime({ offset: true }).optional(),
  /** `nextCursor` of the previous page. */
  cursor: z.string().min(1).max(200).optional(),
});

export type ActivityEventQuery = z.infer<typeof ActivityEventQuerySchema>;

/** The query string `ActivityEventQuerySchema` parses (without `?`). */
export function formatActivityEventQuery(query: ActivityEventQuery): string {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (value !== undefined) params.set(name, value);
  }
  return params.toString();
}

/** Route patterns of the activity log's reading. */
export const ACTIVITY_LOG_API_PATHS = {
  /** GET `ActivityEventQuery` → `ActivityEventPage` (`admin:logs:read`). */
  events: '/api/activity-events',
} as const;
