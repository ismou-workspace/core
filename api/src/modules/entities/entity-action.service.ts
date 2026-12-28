import {
  APP_PROTOCOL_PATHS,
  closePermissions,
  type EntityGrantTarget,
  type EntityPointer,
  type EntityRef,
  entityAction,
  fillPath,
  HANDLER_TOKEN_TYPE,
  type HandledActionCall,
  typePermission,
} from '@ismou-workspace/contracts';
import type { EnrolledApp } from '@ismou-workspace/core-contracts';
import { HTTPException } from 'hono/http-exception';
import type { AppService } from '../apps/app.service';
import type { EntityTypeService } from '../entity-types/entity-type.service';
import type { TokenSigner } from '../oidc/token-signer.service';
import type { EntityAccessService, EntityCaller } from './entity-access.service';
import type { EntityGrantService } from './entity-grant.service';
import { inertResponse, type ProviderGateway, type RangeRequest } from './provider.gateway';

/** A handler token serves one call, right away. */
const HANDLER_TOKEN_TTL_MS = 60 * 1000;

/** Answer headers of a `server` action passed on to the caller. */
const PASSED_ACTION_HEADERS = [
  'accept-ranges',
  'content-length',
  'content-range',
  'content-type',
  'etag',
];

/**
 * Who asks for a `server` action: a consumer app for its account (the account's token, or an
 * entity grant), or the entity's provider as itself (its own token), for the owner.
 */
export type ActionCaller =
  | { kind: 'account'; caller: EntityCaller }
  | { kind: 'provider'; appId: string };

/** What the caller asks for beyond the entity and the action. */
export interface ActionRequest {
  /** The entity's kind, as its type package tells it: which handlers apply. */
  kind: string;
  /** The handling app to run it; the first handling that kind, in the apps' order, otherwise. */
  appId: string | undefined;
  /** What the caller accepts (a picture). */
  accept: string | undefined;
  /** The part of the answer it asks for. */
  part?: RangeRequest;
}

export interface EntityActionServiceOptions {
  entityTypes: Pick<EntityTypeService, 'byId'>;
  appService: Pick<AppService, 'list'>;
  access: EntityAccessService;
  grants: Pick<EntityGrantService, 'issue'>;
  signer: Pick<TokenSigner, 'sign'>;
  gateway: Pick<ProviderGateway, 'raw'>;
}

/**
 * `server` actions (see docs/architecture/entities/actions-and-handlers.md): the core asks an app
 * handling the action on the entity's kind to run it, with a grant of that one entity (the
 * action's permission and what it builds on), and passes
 * its answer on, inert. Neither the caller nor the provider knows the handling app.
 */
export function createEntityActionService({
  entityTypes,
  appService,
  access,
  grants,
  signer,
  gateway,
}: EntityActionServiceOptions) {
  /** The app handling the action on the kind: the one asked for, or the first in order. */
  function handlerFor(typeId: string, action: string, { kind, appId }: ActionRequest): EnrolledApp {
    const handling = appService
      .list()
      .filter((app) => app.handles[typeId]?.[action]?.includes(kind));
    const handler = appId === undefined ? handling[0] : handling.find(({ id }) => id === appId);
    if (!handler) {
      throw new HTTPException(404, { message: `No app handles \`${action}\` for \`${kind}\`.` });
    }
    return handler;
  }

  return {
    /**
     * Runs the action on the entity: the caller reaches it with the action's permission (a
     * provider acts for the owner), the owner allows the provider and the handling app that
     * permission. The handling app's answer goes back as it is, inert.
     */
    async run(
      actor: ActionCaller,
      typeId: string,
      ref: Omit<EntityRef, 'type'>,
      action: string,
      via: EntityPointer | undefined,
      request: ActionRequest,
    ): Promise<Response> {
      const types = entityTypes.byId();
      const type = types.get(typeId);
      if (!type) throw new HTTPException(404, { message: `No entity type \`${typeId}\`.` });
      const declared = entityAction(type, action);
      if (declared?.target !== 'server') {
        throw new HTTPException(404, {
          message: `\`${type.id}\` has no server action \`${action}\`.`,
        });
      }
      const { permission } = declared;
      const entity: EntityRef = { ...ref, type: type.id };
      const provider = access.getProvider(type, ref.providerId, 'read');

      let accountId = ref.ownerId;
      let callerAppId: string;
      let shared: EntityPointer | null = null;
      if (actor.kind === 'account') {
        const { caller } = actor;
        access.requireScope(caller, type, permission);
        const reach = access.reach(caller, types, type, entity, via);
        shared = access.grantFor(reach, permission)?.within ?? null;
        accountId = caller.accountId;
        callerAppId = caller.appId;
      } else {
        if (actor.appId !== ref.providerId) {
          throw new HTTPException(403, { message: 'A provider acts on its own entities only.' });
        }
        callerAppId = actor.appId;
      }
      access.requireOwnerConsent(ref.ownerId, provider, type, permission);

      const handler = handlerFor(type.id, action, request);
      // With what it builds on: a handler that answers or changes the entity reads it first.
      const scopes = closePermissions(type, [permission]).map((each) =>
        typePermission(type.id, each),
      );
      const refused = scopes.find((scope) => !access.ownerAllows(ref.ownerId, handler.id, scope));
      if (refused) {
        throw new HTTPException(409, {
          message: `The owner does not allow ${handler.name} to do this (${refused}).`,
        });
      }
      const target: EntityGrantTarget = { ...entity, via: shared };
      const grant = await grants.issue({
        accountId,
        appId: handler.id,
        permissions: scopes,
        target,
        consentOf: ref.ownerId,
      });
      const call: HandledActionCall = {
        entity: target,
        kind: request.kind,
        grant: { accessToken: grant.accessToken, expiresAt: grant.expiresAt.toISOString() },
      };
      try {
        const answer = await gateway.raw({
          appUrl: handler.url,
          path: fillPath(APP_PROTOCOL_PATHS.handledAction, { type: type.id, action }),
          method: 'POST',
          token: await signer.sign(
            HANDLER_TOKEN_TYPE,
            handler.id,
            { sub: accountId, client_id: callerAppId },
            HANDLER_TOKEN_TTL_MS,
          ),
          body: {
            bytes: await new Response(JSON.stringify(call)).arrayBuffer(),
            contentType: 'application/json',
          },
          accept: request.accept,
          part: request.part,
        });
        return inertResponse(answer, PASSED_ACTION_HEADERS);
      } catch (error) {
        throw access.failure({ app: handler }, error);
      }
    },
  };
}

export type EntityActionService = ReturnType<typeof createEntityActionService>;
