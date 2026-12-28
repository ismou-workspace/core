import { createApiApp, type Logger } from '@ismou-workspace/server-kit';
import { createMiddleware } from 'hono/factory';
import { HTTPException } from 'hono/http-exception';
import type { AccountService } from '../accounts/account.service';
import type { AppService } from '../apps/app.service';
import { ARTEMIS_APP_ID, type ArtemisPlatform } from '../artemis/platform';
import { createEntityRoutes, type EntityRoutesOptions } from '../entities/entity.routes';
import type { EntityToolService } from '../entities/entity-tool.service';
import {
  createEntityTypeRoutes,
  type EntityTypeRoutesOptions,
} from '../entity-types/entity-type.routes';
import type { RequireAccount, RequireAccountEnv } from '../sessions/require-account.middleware';
import type { ArtemisScope } from './artemis-scope';

interface EntityApiEnv {
  Bindings: { artemisAccountId: string };
  Variables: RequireAccountEnv['Variables'];
}

export interface ArtemisEntityApiOptions
  extends Omit<EntityRoutesOptions, 'requireAccount'>,
    Pick<EntityTypeRoutesOptions, 'entityTypeService'> {
  publicUrl: string;
  accountService: Pick<AccountService, 'findWithPermissions'>;
  scope: ArtemisScope;
  entityToolService: Pick<EntityToolService, 'runTool'>;
  appService: Pick<AppService, 'list'>;
  logger?: Logger;
}

/**
 * The core's entity API as Artemis calls it, within the process: the same routes as apps reach,
 * acting for the account named. Never served: only `forAccount` calls it.
 */
export function createArtemisEntityApi({
  publicUrl,
  accountService,
  scope,
  entityToolService,
  appService,
  logger,
  ...routes
}: ArtemisEntityApiOptions): ArtemisPlatform['core'] {
  const actingFor = () =>
    createMiddleware<EntityApiEnv>(async (context, next) => {
      const current = accountService.findWithPermissions(context.env.artemisAccountId);
      if (!current) throw new HTTPException(401, { message: 'Sign in required.' });
      context.set('current', current);
      context.set('caller', { appId: ARTEMIS_APP_ID, permissions: scope(), entity: null });
      await next();
    });
  const requireAccount = Object.assign(actingFor, {
    orEntityGrant: actingFor,
  }) as unknown as RequireAccount;
  const api = createApiApp({
    publicUrl,
    routes: [
      createEntityTypeRoutes({ ...routes, requireAccount }),
      createEntityRoutes({ ...routes, requireAccount }),
    ],
    // No browser reaches these: nothing to forge.
    csrfExemptPrefixes: ['/api/'],
    logger,
  });
  return {
    async forAccount({ accountId }, path, init) {
      return api.fetch(new Request(new URL(path, publicUrl), init), {
        artemisAccountId: accountId,
      });
    },
    callTool({ accountId }, call, signal) {
      return entityToolService.runTool(
        { accountId, appId: ARTEMIS_APP_ID, scope: scope(), entity: null },
        call,
        signal,
      );
    },
    implementedTools() {
      return appService.list().flatMap((app) =>
        Object.entries(app.provides).map(([type, { tools }]) => ({
          type,
          providerId: app.id,
          tools,
        })),
      );
    },
  };
}
