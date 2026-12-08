import { ActivityReportSchema, CORE_ACTIVITY_PATHS } from '@ismou-workspace/contracts';
import {
  ACTIVITY_LOG_API_PATHS,
  type ActivityEventPage,
  ActivityEventQuerySchema,
} from '@ismou-workspace/core-contracts';
import { validate } from '@ismou-workspace/server-kit';
import { Hono } from 'hono';
import type { RequireApp } from '../apps/require-app.middleware';
import type { RequirePermissions } from '../sessions/require-permissions.middleware';
import type { ActivityLog } from './activity-log.service';

export interface ActivityRoutesOptions {
  activityLog: ActivityLog;
  requirePermissions: RequirePermissions;
  requireApp: RequireApp;
}

/** Administrators read the activity log; apps' servers report their own events. */
export function createActivityRoutes({
  activityLog,
  requirePermissions,
  requireApp,
}: ActivityRoutesOptions) {
  return new Hono()
    .get(
      ACTIVITY_LOG_API_PATHS.events,
      requirePermissions('admin:logs:read'),
      validate('query', ActivityEventQuerySchema),
      (context) => {
        context.header('Cache-Control', 'no-store');
        return context.json(
          activityLog.list(context.req.valid('query')) satisfies ActivityEventPage,
        );
      },
    )

    .post(
      CORE_ACTIVITY_PATHS.reports,
      requireApp,
      validate('json', ActivityReportSchema),
      (context) => {
        activityLog.report(context.get('app'), context.req.valid('json'));
        return context.body(null, 204);
      },
    );
}
