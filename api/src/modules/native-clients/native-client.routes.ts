import {
  CORE_WEB_API_PATHS,
  type EnrolledNativeClient,
  type EnrolledNativeClientList,
  NativeClientEnrollmentSchema,
} from '@ismou-workspace/core-contracts';
import { validate } from '@ismou-workspace/server-kit';
import { Hono } from 'hono';
import type { RequirePermissions } from '../sessions/require-permissions.middleware';
import type { NativeClientService } from './native-client.service';

export interface NativeClientRoutesOptions {
  nativeClientService: NativeClientService;
  requirePermissions: RequirePermissions;
}

export function createNativeClientRoutes({
  nativeClientService,
  requirePermissions,
}: NativeClientRoutesOptions) {
  return new Hono()
    .get(CORE_WEB_API_PATHS.nativeClients, requirePermissions('admin:apps:read'), (context) =>
      context.json({ clients: nativeClientService.list() } satisfies EnrolledNativeClientList),
    )
    .post(
      CORE_WEB_API_PATHS.nativeClients,
      requirePermissions('admin:apps:write'),
      validate('json', NativeClientEnrollmentSchema),
      (context) => {
        const client = nativeClientService.enroll(
          context.req.valid('json').manifest,
          context.get('current').account.id,
        );
        return context.json(client satisfies EnrolledNativeClient, 201);
      },
    )
    .delete(CORE_WEB_API_PATHS.nativeClient, requirePermissions('admin:apps:write'), (context) => {
      nativeClientService.revoke(context.req.param('clientId'), context.get('current').account.id);
      return context.body(null, 204);
    });
}
