import {
  AppIdSchema,
  CORE_API_PATHS,
  ENTITY_PARAMS,
  EntityIdSchema,
  type EntityList,
  type EntityPointer,
  type EntityResult,
  type EntitySharing,
  EntityTypeIdSchema,
  type GivenShareList,
  MAX_ENTITY_BODY_BYTES,
  parseEntityListQuery,
  parsePointer,
  ShareInputSchema,
} from '@ismou-workspace/contracts';
import { limitUploadSize, validate } from '@ismou-workspace/server-kit';
import { type Context, Hono } from 'hono';
import { createMiddleware } from 'hono/factory';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import { ARTEMIS_APP_ID, actsAsArtemis } from '../artemis/platform';
import { type AccessTokenService, readBearerToken } from '../oidc/access-token.service';
import type { RequireAccount, RequireAccountEnv } from '../sessions/require-account.middleware';
import type { EntityService } from './entity.service';
import type { EntityCaller } from './entity-access.service';
import type { ActionCaller, EntityActionService } from './entity-action.service';
import type { EntitySharingService } from './entity-sharing.service';
import type { PassedBody } from './provider.gateway';

export interface EntityRoutesOptions {
  entityService: EntityService;
  entitySharingService: EntitySharingService;
  entityActionService: EntityActionService;
  requireAccount: RequireAccount;
  accessTokens: Pick<AccessTokenService, 'findAppToken'>;
  /** What the core's own pages may do with entities, acting as Artemis. */
  artemisScope: () => readonly string[];
}

/** Hono environment of the broker: an account's caller, or an app acting as itself. */
interface EntityRoutesEnv {
  Variables: RequireAccountEnv['Variables'] & {
    /** An app calling with its own token: only a provider asking for a `server` action may. */
    actingApp?: string;
  };
}

/** Every route of the broker lives under it. */
export const ENTITIES_PREFIX = '/api/entities/';

const TypeParamSchema = z.object({ type: EntityTypeIdSchema });
const ProviderParamsSchema = TypeParamSchema.extend({ providerId: z.string().min(1).max(64) });
const EntityParamsSchema = ProviderParamsSchema.extend({
  ownerId: z.string().min(1).max(64),
  entityId: EntityIdSchema,
});
const OperationParamsSchema = EntityParamsSchema.extend({ operation: z.string().min(1).max(40) });
const ActionParamsSchema = EntityParamsSchema.extend({ action: z.string().min(1).max(40) });
const ActionQuerySchema = z.object({
  kind: z.string().min(1).max(40),
  app: AppIdSchema.optional(),
});
const ShareParamsSchema = EntityParamsSchema.extend({ accountId: z.string().min(1).max(64) });

const OPERATION_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];
const BODYLESS_METHODS = ['GET', 'HEAD'];

/**
 * Consumers are apps' servers, with an account's token (or an entity grant), and Artemis: the
 * core's session, or a device allowed to use it, reaches entities as it does. An app acting as itself asks
 * for `server` actions only.
 */
function callerOf(
  context: Context<EntityRoutesEnv>,
  artemisScope: () => readonly string[],
): EntityCaller {
  if (context.get('actingApp') !== undefined) {
    throw new HTTPException(403, { message: 'An app acts as itself on server actions only.' });
  }
  const { appId, permissions, entity } = context.get('caller');
  const accountId = context.get('current').account.id;
  if (entity === null && actsAsArtemis(appId, permissions)) {
    return { accountId, appId: ARTEMIS_APP_ID, scope: artemisScope(), entity: null };
  }
  if (appId === null) {
    throw new HTTPException(403, { message: 'Entities are reached through an app.' });
  }
  return { accountId, appId, scope: permissions, entity };
}

/** `?via=<type>:<id>`: the shared entity the call goes through. */
function viaOf(context: Context): EntityPointer | undefined {
  const value = context.req.query(ENTITY_PARAMS.via);
  if (value === undefined) return undefined;
  const via = parsePointer(value);
  if (!via) throw new HTTPException(400, { message: 'Expected `via=<type>:<id>`.' });
  return via;
}

/** The request's body, passed on unread (JSON, or a multipart form with a file). */
async function bodyOf(context: Context): Promise<PassedBody | undefined> {
  const contentType = context.req.header('content-type') ?? null;
  const bytes = await context.req.arrayBuffer();
  return contentType || bytes.byteLength ? { bytes, contentType } : undefined;
}

/** The part of a large answer asked for. */
const partOf = (context: Context) => ({
  range: context.req.header('range'),
  ifRange: context.req.header('if-range'),
});

const refOf = ({ providerId, ownerId, entityId }: z.infer<typeof EntityParamsSchema>) => ({
  providerId,
  ownerId,
  id: entityId,
});

/**
 * The entities broker, for apps' servers acting for an account (its access token, or an entity
 * grant), and for a provider asking for a `server` action as itself: what each call needs is
 * checked by the services.
 */
export function createEntityRoutes({
  entityService,
  entitySharingService,
  entityActionService,
  requireAccount,
  accessTokens,
  artemisScope,
}: EntityRoutesOptions) {
  const limitBody = limitUploadSize(MAX_ENTITY_BODY_BYTES, 'The request is too large.');
  const requireAccountOrGrant = requireAccount.orEntityGrant();

  /** An app's own token (`client_credentials`) names the app; an account's goes on as usual. */
  const requireCaller = createMiddleware<EntityRoutesEnv>(async (context, next) => {
    const token = readBearerToken(context.req.header('Authorization'));
    const actingApp = token ? await accessTokens.findAppToken(token) : undefined;
    context.set('actingApp', actingApp);
    if (actingApp !== undefined) return next();
    return requireAccountOrGrant(context, next);
  });

  return new Hono<EntityRoutesEnv>()
    .get(
      CORE_API_PATHS.givenShares,
      requireCaller,
      validate('param', TypeParamSchema),
      (context) => {
        const shares = entitySharingService.given(
          callerOf(context, artemisScope),
          context.req.valid('param').type,
        );
        context.header('Cache-Control', 'no-store');
        return context.json({ shares } satisfies GivenShareList);
      },
    )
    .use(`${ENTITIES_PREFIX}*`, requireCaller, async (context, next) => {
      await next();
      // The core's own pages get what a provider answers on the core's origin: never to run.
      if (context.req.header('Authorization') === undefined) {
        context.header('content-security-policy', "default-src 'none'; sandbox");
        context.header('x-content-type-options', 'nosniff');
      }
      // Entities belong to accounts: no cache keeps them, unless a provider's answer says so.
      if (!context.res.headers.has('cache-control')) context.header('Cache-Control', 'no-store');
    })
    .get(CORE_API_PATHS.entities, validate('param', TypeParamSchema), async (context) => {
      const { filter, params } = parseEntityListQuery(context.req.query());
      const list = await entityService.list(
        callerOf(context, artemisScope),
        context.req.valid('param').type,
        filter,
        params,
      );
      return context.json(list satisfies EntityList);
    })
    .post(
      CORE_API_PATHS.providerEntities,
      limitBody,
      validate('param', ProviderParamsSchema),
      async (context) => {
        const { type, providerId } = context.req.valid('param');
        const result = await entityService.create(
          callerOf(context, artemisScope),
          type,
          providerId,
          context.req.query(ENTITY_PARAMS.parent),
          viaOf(context),
          await bodyOf(context),
          context.req.query(ENTITY_PARAMS.place),
        );
        return context.json(result satisfies EntityResult, 201);
      },
    )
    .get(CORE_API_PATHS.entity, validate('param', EntityParamsSchema), async (context) => {
      const params = context.req.valid('param');
      const result = await entityService.read(
        callerOf(context, artemisScope),
        params.type,
        refOf(params),
        viaOf(context),
      );
      return context.json(result satisfies EntityResult);
    })
    .patch(
      CORE_API_PATHS.entity,
      limitBody,
      validate('param', EntityParamsSchema),
      async (context) => {
        const params = context.req.valid('param');
        const result = await entityService.update(
          callerOf(context, artemisScope),
          params.type,
          refOf(params),
          context.req.query(ENTITY_PARAMS.parent),
          viaOf(context),
          await bodyOf(context),
        );
        return context.json(result satisfies EntityResult);
      },
    )
    .delete(CORE_API_PATHS.entity, validate('param', EntityParamsSchema), async (context) => {
      const params = context.req.valid('param');
      await entityService.delete(
        callerOf(context, artemisScope),
        params.type,
        refOf(params),
        viaOf(context),
      );
      return context.body(null, 204);
    })
    .on(
      OPERATION_METHODS,
      CORE_API_PATHS.entityOperation,
      limitBody,
      validate('param', OperationParamsSchema),
      async (context) => {
        const params = context.req.valid('param');
        const query = new URL(context.req.url).searchParams;
        query.delete(ENTITY_PARAMS.via);
        const method = context.req.method;
        return entityService.operation(
          callerOf(context, artemisScope),
          params.type,
          refOf(params),
          params.operation,
          viaOf(context),
          {
            method,
            query,
            body: BODYLESS_METHODS.includes(method) ? undefined : await bodyOf(context),
            accept: context.req.header('accept'),
            part: partOf(context),
          },
        );
      },
    )
    .post(
      CORE_API_PATHS.entityAction,
      validate('param', ActionParamsSchema),
      validate('query', ActionQuerySchema),
      async (context) => {
        const params = context.req.valid('param');
        const { kind, app } = context.req.valid('query');
        const actingApp = context.get('actingApp');
        const actor: ActionCaller =
          actingApp === undefined
            ? { kind: 'account', caller: callerOf(context, artemisScope) }
            : { kind: 'provider', appId: actingApp };
        return entityActionService.run(
          actor,
          params.type,
          refOf(params),
          params.action,
          viaOf(context),
          { kind, appId: app, accept: context.req.header('accept'), part: partOf(context) },
        );
      },
    )
    .get(CORE_API_PATHS.entityShares, validate('param', EntityParamsSchema), async (context) => {
      const params = context.req.valid('param');
      const sharing = await entitySharingService.list(
        callerOf(context, artemisScope),
        params.type,
        refOf(params),
        viaOf(context),
      );
      return context.json(sharing satisfies EntitySharing);
    })
    .put(
      CORE_API_PATHS.entityShare,
      validate('param', ShareParamsSchema),
      validate('json', ShareInputSchema),
      async (context) => {
        const params = context.req.valid('param');
        const sharing = await entitySharingService.grant(
          callerOf(context, artemisScope),
          params.type,
          refOf(params),
          params.accountId,
          viaOf(context),
          context.req.valid('json'),
        );
        return context.json(sharing satisfies EntitySharing);
      },
    )
    .delete(CORE_API_PATHS.entityShare, validate('param', ShareParamsSchema), async (context) => {
      const params = context.req.valid('param');
      await entitySharingService.remove(
        callerOf(context, artemisScope),
        params.type,
        refOf(params),
        params.accountId,
        viaOf(context),
      );
      return context.body(null, 204);
    });
}
