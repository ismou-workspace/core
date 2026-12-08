import {
  type ApiErrorBody,
  ChangeReportSchema,
  CORE_CHANGE_PATHS,
} from '@ismou-workspace/contracts';
import { validate } from '@ismou-workspace/server-kit';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { type AccountService, holdsPermission } from '../accounts/account.service';
import type { RequireApp } from '../apps/require-app.middleware';
import { type AccessTokenService, readBearerToken } from '../oidc/access-token.service';
import type { ChangeHub } from './change-hub.service';
import type { ChangeReportService } from './change-report.service';

export interface ChangeRoutesOptions {
  hub: Pick<ChangeHub, 'open'>;
  changeReports: Pick<ChangeReportService, 'report'>;
  accessTokens: Pick<AccessTokenService, 'findAccountToken'>;
  accountService: Pick<AccountService, 'findWithPermissions'>;
  requireApp: RequireApp;
}

/**
 * Live updates (see docs/architecture/live-updates.md in the SDK): apps' servers report what
 * changed; pages, through their app's relay, stream what they may hear of it.
 */
export function createChangeRoutes({
  hub,
  changeReports,
  accessTokens,
  accountService,
  requireApp,
}: ChangeRoutesOptions) {
  return new Hono()
    .get(CORE_CHANGE_PATHS.stream, async (context) => {
      // An account's token, as the relay sends it: no entity grant, no core session.
      const token = readBearerToken(context.req.header('Authorization'));
      const grant = token ? await accessTokens.findAccountToken(token) : undefined;
      const current = grant && accountService.findWithPermissions(grant.accountId);
      if (!token || !grant || !current) {
        throw new HTTPException(401, { message: 'Sign in required.' });
      }
      if (grant.entity) {
        throw new HTTPException(403, { message: 'An entity grant reaches its entity only.' });
      }

      const encoder = new TextEncoder();
      let close = () => {};
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          close = hub.open(
            {
              accountId: grant.accountId,
              appId: grant.appId,
              scope: new Set(
                grant.permissions.filter((permission) => holdsPermission(current, permission)),
              ),
              token,
              expiresAt: grant.expiresAt,
              write: (chunk) => controller.enqueue(encoder.encode(chunk)),
              end: () => controller.close(),
            },
            context.req.header('last-event-id'),
          );
        },
        // The page left.
        cancel: () => close(),
      });
      context.req.raw.signal.addEventListener('abort', () => close(), { once: true });
      return new Response(body, {
        headers: {
          'content-type': 'text/event-stream',
          'cache-control': 'no-store',
          // A proxy in front of the core passes each event on at once.
          'x-accel-buffering': 'no',
        },
      });
    })

    .post(
      CORE_CHANGE_PATHS.reports,
      requireApp,
      validate('json', ChangeReportSchema),
      (context) => {
        const refused = changeReports.report(context.get('app'), context.req.valid('json'));
        if (refused) {
          const body: ApiErrorBody = {
            error: { message: 'Too many changes reported: slow down.' },
          };
          return context.json(body, 429, { 'retry-after': String(refused.retryAfter) });
        }
        return context.body(null, 202);
      },
    );
}
