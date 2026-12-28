import {
  CORE_UPDATE_API_PATHS,
  type CoreStatus,
  CoreStatusQuerySchema,
} from '@ismou-workspace/core-contracts';
import { validate } from '@ismou-workspace/server-kit';
import { Hono } from 'hono';
import type { RequirePermissions } from '../sessions/require-permissions.middleware';
import type { CoreUpdateService } from './core-update.service';

export interface CoreUpdateRoutesOptions {
  coreUpdateService: CoreUpdateService;
  requirePermissions: RequirePermissions;
}

/** The core's version and its updates, for administrators of apps (`admin:apps:*`). */
export function createCoreUpdateRoutes({
  coreUpdateService,
  requirePermissions,
}: CoreUpdateRoutesOptions) {
  return new Hono()
    .get(
      CORE_UPDATE_API_PATHS.update,
      requirePermissions('admin:apps:read'),
      validate('query', CoreStatusQuerySchema),
      async (context) => {
        context.header('Cache-Control', 'no-store');
        const status = await coreUpdateService.status(context.req.valid('query').fresh);
        return context.json(status satisfies CoreStatus);
      },
    )
    .post(CORE_UPDATE_API_PATHS.update, requirePermissions('admin:apps:write'), async (context) => {
      const status = await coreUpdateService.update(context.get('current').account.id);
      return context.json(status satisfies CoreStatus, 202);
    });
}
