import { AppManifestSchema, type AppOrigins, CORE_API_PATHS } from '@ismou-workspace/contracts';
import {
  AppOrderSchema,
  AppRevocationQuerySchema,
  CORE_WEB_API_PATHS,
  type EnrolledApp,
  type EnrolledAppList,
  EnrollmentRequestSchema,
  type EnrollmentReview,
} from '@ismou-workspace/core-contracts';
import { validate } from '@ismou-workspace/server-kit';
import { Hono } from 'hono';
import type { RequirePermissions } from '../sessions/require-permissions.middleware';
import type { AppService } from './app.service';
import type { RequireApp } from './require-app.middleware';

export interface AppRoutesOptions {
  appService: AppService;
  requirePermissions: RequirePermissions;
  requireApp: RequireApp;
}

export function createAppRoutes({ appService, requirePermissions, requireApp }: AppRoutesOptions) {
  return (
    new Hono()
      .get(CORE_WEB_API_PATHS.apps, requirePermissions('admin:apps:read'), (context) =>
        context.json({ apps: appService.list() } satisfies EnrolledAppList),
      )
      .post(
        CORE_WEB_API_PATHS.enrollmentReviews,
        requirePermissions('admin:apps:write'),
        validate('json', EnrollmentRequestSchema),
        async (context) => {
          const review = await appService.review(context.req.valid('json'));
          return context.json(review satisfies EnrollmentReview);
        },
      )
      .post(
        CORE_WEB_API_PATHS.apps,
        requirePermissions('admin:apps:write'),
        validate('json', EnrollmentRequestSchema),
        async (context) => {
          const app = await appService.enroll(
            context.req.valid('json'),
            context.get('current').account.id,
          );
          return context.json(app satisfies EnrolledApp, 201);
        },
      )
      .put(
        CORE_WEB_API_PATHS.appOrder,
        requirePermissions('admin:apps:write'),
        validate('json', AppOrderSchema),
        (context) => {
          const { appIds } = context.req.valid('json');
          appService.reorder(appIds, context.get('current').account.id);
          return context.body(null, 204);
        },
      )
      .post(
        CORE_WEB_API_PATHS.appPendingUpdate,
        requirePermissions('admin:apps:write'),
        (context) => {
          const app = appService.approveUpdate(
            context.req.param('appId'),
            context.get('current').account.id,
          );
          return context.json(app satisfies EnrolledApp);
        },
      )
      .delete(
        CORE_WEB_API_PATHS.appPendingUpdate,
        requirePermissions('admin:apps:write'),
        (context) => {
          appService.declineUpdate(context.req.param('appId'), context.get('current').account.id);
          return context.body(null, 204);
        },
      )
      .delete(
        CORE_WEB_API_PATHS.app,
        requirePermissions('admin:apps:write'),
        validate('query', AppRevocationQuerySchema),
        (context) => {
          appService.revoke(
            context.req.param('appId'),
            context.get('current').account.id,
            context.req.valid('query').deleteFiles,
          );
          return context.body(null, 204);
        },
      )
      // The app itself, with its `client_credentials` token.
      .get(CORE_API_PATHS.appOrigins, requireApp, (context) =>
        context.json({ origins: appService.origins() } satisfies AppOrigins),
      )
      .put(
        CORE_API_PATHS.appManifest,
        requireApp,
        validate('json', AppManifestSchema),
        (context) => {
          appService.receiveManifest(context.get('app').id, context.req.valid('json'));
          return context.body(null, 204);
        },
      )
  );
}
