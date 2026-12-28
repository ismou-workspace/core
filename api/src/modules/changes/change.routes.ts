import {
  type ApiErrorBody,
  ChangeReportSchema,
  CORE_CHANGE_PATHS,
} from '@ismou-workspace/contracts';
import { validate } from '@ismou-workspace/server-kit';
import { type Context, Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { type AccountService, holdsPermission } from '../accounts/account.service';
import type { RequireApp } from '../apps/require-app.middleware';
import { ARTEMIS_APP_ID, actsAsArtemis } from '../artemis/platform';
import { type AccessTokenService, readBearerToken } from '../oidc/access-token.service';
import type { ChangeHub, StreamClient } from './change-hub.service';
import type { ChangeReportService } from './change-report.service';

export interface ChangeRoutesOptions {
  hub: Pick<ChangeHub, 'open'>;
  changeReports: Pick<ChangeReportService, 'report'>;
  accessTokens: Pick<AccessTokenService, 'findAccountToken'>;
  accountService: Pick<AccountService, 'findWithPermissions'>;
  requireApp: RequireApp;
  /**
   * The stream of the core's own pages, which hear what Artemis may read and Artemis's topics:
   * `undefined` without a core session.
   */
  coreStream: (context: Context) => CoreStream | undefined;
  /** What a device allowed to use Artemis hears: what its pages do. */
  artemisScope: () => readonly string[];
}

export type CoreStream = Omit<StreamClient, 'write' | 'end'>;

/**
 * Live updates (see docs/architecture/live-updates.md in the SDK): apps' servers report what
 * changed; pages, through their app's relay or on the core itself, stream what they may hear of
 * it.
 */
export function createChangeRoutes({
  hub,
  changeReports,
  accessTokens,
  accountService,
  requireApp,
  coreStream,
  artemisScope,
}: ChangeRoutesOptions) {
  /** An account's token, as an app's relay or a native client sends it: no entity grant. */
  async function tokenStream(token: string): Promise<CoreStream> {
    const grant = await accessTokens.findAccountToken(token);
    const current = grant && accountService.findWithPermissions(grant.accountId);
    if (!grant || !current) {
      throw new HTTPException(401, { message: 'Sign in required.' });
    }
    if (grant.entity) {
      throw new HTTPException(403, { message: 'An entity grant reaches its entity only.' });
    }
    const held = grant.permissions.filter((permission) => holdsPermission(current, permission));
    const artemis = actsAsArtemis(grant.appId, held);
    return {
      accountId: grant.accountId,
      appId: artemis ? ARTEMIS_APP_ID : grant.appId,
      scope: artemis ? { has: (permission) => artemisScope().includes(permission) } : new Set(held),
      isValid: async () => (await accessTokens.findAccountToken(token)) !== undefined,
      expiresAt: grant.expiresAt,
    };
  }

  return new Hono()
    .get(CORE_CHANGE_PATHS.stream, async (context) => {
      const token = readBearerToken(context.req.header('Authorization'));
      const stream = token ? await tokenStream(token) : coreStream(context);
      if (!stream) throw new HTTPException(401, { message: 'Sign in required.' });

      const encoder = new TextEncoder();
      let close = () => {};
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          close = hub.open(
            {
              ...stream,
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
