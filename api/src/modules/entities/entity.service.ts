import {
  APP_PROTOCOL_PATHS,
  allPermissions,
  ENTITY_PARAMS,
  type Entity,
  type EntityAccess,
  type EntityList,
  type EntityPointer,
  type EntityProviderList,
  type EntityRef,
  type EntityResult,
  type EntityTypeDefinition,
  fillPath,
  isProviderSelected,
  type ProviderEntity,
  ProviderEntityListSchema,
  ProviderEntitySchema,
  type ProviderFilter,
  parseOwnedId,
  STANDARD_OPERATIONS,
  typePermission,
} from '@ismou-workspace/contracts';
import type { Logger } from '@ismou-workspace/server-kit';
import { HTTPException } from 'hono/http-exception';
import { type EntityTypeService, typeLineageOf } from '../entity-types/entity-type.service';
import {
  type EntityAccessService,
  type EntityCaller,
  type Grant,
  inheritedPermissions,
  isGone,
  refuseEntityGrant,
  samePointer,
  type TypeProvider,
  unitePermissions,
} from './entity-access.service';
import type { EntityShareRepository } from './entity-share.repository';
import { inertResponse, type PassedBody, type ProviderGateway } from './provider.gateway';

/** Answer headers of an operation passed on to the consumer. */
const PASSED_RESPONSE_HEADERS = [
  'cache-control',
  'content-disposition',
  'content-length',
  'content-type',
];

/** One list call: one provider, for one owner, possibly within one shared entity. */
interface ListCall {
  provider: TypeProvider;
  ownerId: string;
  within: EntityPointer | undefined;
  access: EntityAccess;
}

const ownedBy = ({ provider, ownerId }: ListCall) => ({ providerId: provider.app.id, ownerId });

/** An operation of the type, as the consumer sent it. */
export interface OperationRequest {
  method: string;
  /** Its parameters but `via`, passed on. */
  query: URLSearchParams;
  body: PassedBody | undefined;
  accept: string | undefined;
}

export interface EntityServiceOptions {
  entityTypes: Pick<EntityTypeService, 'byId'>;
  access: EntityAccessService;
  shares: Pick<EntityShareRepository, 'listForAccount'>;
  gateway: ProviderGateway;
  /** Where a provider that could not list is logged. */
  logger: Logger;
}

/**
 * The entities broker (see docs/architecture/entities/operations.md): consumers act on entities
 * of a type for an account, the core checks access and routes each call to the provider, with a
 * token minted for that call. Data passes through unread.
 */
export function createEntityService({
  entityTypes,
  access,
  shares,
  gateway,
  logger,
}: EntityServiceOptions) {
  function getType(typeId: string) {
    const types = entityTypes.byId();
    const type = types.get(typeId);
    if (!type) throw new HTTPException(404, { message: `No entity type \`${typeId}\`.` });
    return { types, type };
  }

  /** What one call to one entity needs: its type, provider, permission and reach. */
  function prepare(
    caller: EntityCaller,
    typeId: string,
    ref: Omit<EntityRef, 'type'>,
    operation: string,
    via: EntityPointer | undefined,
  ) {
    const { types, type } = getType(typeId);
    const permission = access.permissionFor(type, operation);
    access.requireScope(caller, type, permission);
    const provider = access.getProvider(type, ref.providerId, operation);
    const entity: EntityRef = { ...ref, type: type.id };
    const reach = access.reach(caller, types, type, entity, via);
    const grant = access.grantFor(reach, permission);
    access.requireOwnerConsent(ref.ownerId, provider, type, permission, caller);
    return { types, type, permission, provider, entity, reach, grant };
  }

  /**
   * Where a creation or a move goes: a parent of the type's parent type, at the same provider
   * and owner, on which the caller holds the create permission (by name).
   */
  function parentReach(
    caller: EntityCaller,
    types: ReadonlyMap<string, EntityTypeDefinition>,
    type: EntityTypeDefinition,
    parent: Omit<EntityRef, 'type'>,
    via: EntityPointer | undefined,
  ) {
    const parentType = type.parent ? types.get(type.parent) : undefined;
    if (!parentType) throw new HTTPException(400, { message: `\`${type.id}\` has no parent.` });
    const permission = access.permissionFor(type, 'create');
    const reach = access.reach(caller, types, parentType, { ...parent, type: parentType.id }, via);
    const grant = access.grantFor(reach, permission);
    return { parentType, permission, reach, grant };
  }

  /** Runs a call to the provider; its failure is noted (`onFailure`), then relayed or a 502. */
  async function callFor<Result>(
    provider: TypeProvider,
    request: () => Promise<Result>,
    onFailure?: (error: unknown) => void,
  ): Promise<Result> {
    try {
      return await request();
    } catch (error) {
      onFailure?.(error);
      throw access.failure(provider, error);
    }
  }

  const result = (
    caller: EntityCaller,
    type: EntityTypeDefinition,
    provider: TypeProvider,
    ownerId: string,
    entity: ProviderEntity,
    entityAccess: EntityAccess,
  ): EntityResult => ({
    provider: access.summaryOf(provider, caller, type, true),
    entity: access.entityOf(type, provider, ownerId, entity, entityAccess),
  });

  return {
    /**
     * Who provides each type the caller may list, in the apps' order, without asking them
     * anything: whether the account allowed each (`consented`). An assistant offers the types one
     * of whose providers is consented.
     */
    providers(caller: EntityCaller): EntityProviderList['providers'] {
      refuseEntityGrant(caller);
      return [...entityTypes.byId().values()].flatMap((type) => {
        const scope = typePermission(type.id, access.permissionFor(type, 'list'));
        if (!caller.scope.includes(scope)) return [];
        return access.providersOf(type).map((provider) => {
          const { available: _available, ...summary } = access.summaryOf(
            provider,
            caller,
            type,
            true,
          );
          return { type: type.id, provider: summary };
        });
      });
    },

    /**
     * Every entity of the type the caller reaches, in parallel: its own, at every provider it
     * allowed, then those shared with it (on the entity or an ancestor), at their providers, as
     * their owners within each share. One entity reached twice holds both permissions; a provider
     * that fails is unavailable. `params` go on to the providers.
     */
    async list(
      caller: EntityCaller,
      typeId: string,
      filter: ProviderFilter,
      params: Record<string, string>,
    ): Promise<EntityList> {
      refuseEntityGrant(caller);
      const { types, type } = getType(typeId);
      const permission = access.permissionFor(type, 'list');
      access.requireScope(caller, type, permission);
      const scope = typePermission(type.id, permission);
      const providers = access
        .providersOf(type)
        .filter(({ app }) => isProviderSelected(filter, app.id));
      const lineage = typeLineageOf(types, type);

      const calls: ListCall[] = providers
        .filter(
          ({ app }) =>
            access.actsForOwner(caller, caller.accountId) ||
            access.ownerAllows(caller.accountId, app.id, scope),
        )
        .map((provider) => ({
          provider,
          ownerId: caller.accountId,
          within: undefined,
          access: { permissions: allPermissions(type), via: null },
        }));
      for (const share of shares.listForAccount(
        caller.accountId,
        lineage.map(({ id }) => id),
      )) {
        const provider = providers.find(({ app }) => app.id === share.entity.providerId);
        const sharedType = lineage.find(({ id }) => id === share.entity.type);
        if (!provider || !sharedType || share.entity.ownerId === caller.accountId) continue;
        const permissions = inheritedPermissions(type, sharedType, share.permissions);
        if (!permissions.includes(permission)) continue;
        if (!access.ownerAllows(share.entity.ownerId, provider.app.id, scope)) continue;
        const within = { type: share.entity.type, id: share.entity.id };
        calls.push({
          provider,
          ownerId: share.entity.ownerId,
          within,
          access: { permissions, via: within },
        });
      }

      const query = new URLSearchParams(params);
      const path = fillPath(APP_PROTOCOL_PATHS.providedEntities, { type: type.id });
      const answers = await Promise.all(
        calls.map(async (call) => {
          try {
            const { entities, active } = await gateway.json(
              {
                appUrl: call.provider.app.url,
                path,
                query,
                method: 'GET',
                token: await access.tokenFor(
                  call.provider,
                  caller,
                  call.ownerId,
                  scope,
                  call.within,
                ),
              },
              ProviderEntityListSchema,
            );
            return { call, entities, failed: false, inactive: active === false };
          } catch (error) {
            if (call.within && isGone(error)) {
              // The shared entity is gone, not the provider.
              access.forgetIfGone(error, { ...call.within, ...ownedBy(call) });
              return { call, entities: [], failed: false, inactive: false };
            }
            logger.warn(
              { err: error, providerId: call.provider.app.id },
              'A provider could not list',
            );
            return { call, entities: [], failed: true, inactive: false };
          }
        }),
      );

      const merged = new Map<string, Entity>();
      for (const { call, entities } of answers) {
        for (const provided of entities) {
          const entity = access.entityOf(type, call.provider, call.ownerId, provided, call.access);
          const key = JSON.stringify([entity.providerId, entity.ownerId, entity.id]);
          const known = merged.get(key);
          if (!known) {
            merged.set(key, entity);
            continue;
          }
          // Reached twice (its own share and an ancestor's): both permissions, the first `via`.
          known.access = {
            permissions: unitePermissions(
              type,
              known.access.permissions,
              entity.access.permissions,
            ),
            via: known.access.via,
          };
        }
      }
      const failed = new Set(
        answers.filter((answer) => answer.failed).map(({ call }) => call.provider.app.id),
      );
      // What the caller's own list there said (shares hold nothing about the caller's places).
      const inactive = new Set(
        answers
          .filter((answer) => answer.inactive && answer.call.ownerId === caller.accountId)
          .map(({ call }) => call.provider.app.id),
      );
      return {
        providers: providers.map((provider) => ({
          ...access.summaryOf(provider, caller, type, !failed.has(provider.app.id)),
          ...(inactive.has(provider.app.id) && { active: false }),
        })),
        entities: [...merged.values()],
      };
    },

    /**
     * Creates at the provider: the caller's own, or in `parent` (`<ownerId>:<id>`), owned by the
     * parent's owner, when the caller holds the create permission on it. The body goes on unread.
     */
    async create(
      caller: EntityCaller,
      typeId: string,
      providerId: string,
      parent: string | undefined,
      via: EntityPointer | undefined,
      body: PassedBody | undefined,
    ): Promise<EntityResult> {
      refuseEntityGrant(caller);
      const { types, type } = getType(typeId);
      const permission = access.permissionFor(type, 'create');
      access.requireScope(caller, type, permission);
      const provider = access.getProvider(type, providerId, 'create');

      let ownerId = caller.accountId;
      let grant: Grant | undefined;
      let entityAccess: EntityAccess = { permissions: allPermissions(type), via: null };
      const query = new URLSearchParams();
      if (parent !== undefined) {
        const owned = parseOwnedId(parent);
        if (!owned) {
          throw new HTTPException(400, { message: 'Expected `parent=<ownerId>:<id>`.' });
        }
        const inParent = parentReach(caller, types, type, { ...owned, providerId }, via);
        ownerId = owned.ownerId;
        grant = inParent.grant;
        if (grant) {
          entityAccess = {
            permissions: inheritedPermissions(
              type,
              inParent.parentType,
              inParent.reach.access.permissions,
            ),
            via: inParent.reach.access.via,
          };
        }
        query.set(ENTITY_PARAMS.parent, owned.id);
      }
      access.requireOwnerConsent(ownerId, provider, type, permission, caller);

      const created = await callFor(provider, async () =>
        gateway.json(
          {
            appUrl: provider.app.url,
            path: fillPath(APP_PROTOCOL_PATHS.providedEntities, { type: type.id }),
            query,
            method: 'POST',
            token: await access.tokenFor(
              provider,
              caller,
              ownerId,
              typePermission(type.id, permission),
              grant?.within,
            ),
            body,
          },
          ProviderEntitySchema,
        ),
      );
      return result(caller, type, provider, ownerId, created, entityAccess);
    },

    async read(
      caller: EntityCaller,
      typeId: string,
      ref: Omit<EntityRef, 'type'>,
      via: EntityPointer | undefined,
    ): Promise<EntityResult> {
      const { type, permission, provider, entity, reach, grant } = prepare(
        caller,
        typeId,
        ref,
        'read',
        via,
      );
      const read = await callFor(
        provider,
        async () =>
          gateway.json(
            {
              appUrl: provider.app.url,
              path: fillPath(APP_PROTOCOL_PATHS.providedEntity, {
                type: type.id,
                entityId: ref.id,
              }),
              method: 'GET',
              token: await access.tokenFor(
                provider,
                caller,
                ref.ownerId,
                typePermission(type.id, permission),
                grant?.within,
              ),
            },
            ProviderEntitySchema,
          ),
        (error) => access.forgetIfGone(error, entity),
      );
      return result(caller, type, provider, ref.ownerId, read, reach.access);
    },

    /**
     * Changes the entity at its provider (the body goes on unread), and moves it when `parent`
     * names another parent of the same owner: that needs the create permission there, and the
     * call stays within one share (`via`) reaching both.
     */
    async update(
      caller: EntityCaller,
      typeId: string,
      ref: Omit<EntityRef, 'type'>,
      parent: string | undefined,
      via: EntityPointer | undefined,
      body: PassedBody | undefined,
    ): Promise<EntityResult> {
      const { types, type, permission, provider, entity, reach, grant } = prepare(
        caller,
        typeId,
        ref,
        'update',
        via,
      );
      const query = new URLSearchParams();
      let within = grant?.within;
      if (parent !== undefined) {
        if (!parent) throw new HTTPException(400, { message: 'Expected `parent=<id>`.' });
        const target = parentReach(caller, types, type, { ...ref, id: parent }, via);
        if (target.grant) {
          // Like a shared Drive folder: its editors reorganize what lies within it, and only the
          // owner moves anything out. One share (`via`) must give both the update on the entity
          // and the creation in the new parent; it becomes the token's one `within`.
          const holds = (grants: Grant[], needed: string) =>
            grants.some(
              (candidate) =>
                via !== undefined &&
                samePointer(candidate.within, via) &&
                candidate.permissions.includes(needed),
            );
          if (!holds(reach.grants, permission) || !holds(target.reach.grants, target.permission)) {
            throw new HTTPException(403, {
              message: 'Moving a shared entity stays within one share of an ancestor (`via`).',
            });
          }
          within = via;
        }
        query.set(ENTITY_PARAMS.parent, parent);
      }
      const updated = await callFor(
        provider,
        async () =>
          gateway.json(
            {
              appUrl: provider.app.url,
              path: fillPath(APP_PROTOCOL_PATHS.providedEntity, {
                type: type.id,
                entityId: ref.id,
              }),
              query,
              method: 'PATCH',
              token: await access.tokenFor(
                provider,
                caller,
                ref.ownerId,
                typePermission(type.id, permission),
                within,
              ),
              body,
            },
            ProviderEntitySchema,
          ),
        (error) => access.forgetIfGone(error, entity),
      );
      return result(caller, type, provider, ref.ownerId, updated, reach.access);
    },

    /** Deletes the entity at its provider; its shares go with it. */
    async delete(
      caller: EntityCaller,
      typeId: string,
      ref: Omit<EntityRef, 'type'>,
      via: EntityPointer | undefined,
    ): Promise<void> {
      const { type, permission, provider, entity, grant } = prepare(
        caller,
        typeId,
        ref,
        'delete',
        via,
      );
      await callFor(
        provider,
        async () =>
          gateway.empty({
            appUrl: provider.app.url,
            path: fillPath(APP_PROTOCOL_PATHS.providedEntity, { type: type.id, entityId: ref.id }),
            method: 'DELETE',
            token: await access.tokenFor(
              provider,
              caller,
              ref.ownerId,
              typePermission(type.id, permission),
              grant?.within,
            ),
          }),
        (error) => access.forgetIfGone(error, entity),
      );
      access.forget(entity);
    },

    /**
     * One of the type's own operations: the provider's answer goes back as it is, status and
     * headers included; anything but JSON inert (`nosniff`, a sandbox).
     */
    async operation(
      caller: EntityCaller,
      typeId: string,
      ref: Omit<EntityRef, 'type'>,
      operation: string,
      via: EntityPointer | undefined,
      request: OperationRequest,
    ): Promise<Response> {
      if ((STANDARD_OPERATIONS as readonly string[]).includes(operation)) {
        throw new HTTPException(404, {
          message: `\`${operation}\` is not an operation of its own.`,
        });
      }
      const { type, permission, provider, grant } = prepare(caller, typeId, ref, operation, via);
      const entity: EntityRef = { ...ref, type: type.id };
      const answer = await callFor(
        provider,
        async () =>
          gateway.raw({
            appUrl: provider.app.url,
            path: fillPath(APP_PROTOCOL_PATHS.providedOperation, {
              type: type.id,
              entityId: ref.id,
              operation,
            }),
            query: request.query,
            method: request.method,
            token: await access.tokenFor(
              provider,
              caller,
              ref.ownerId,
              typePermission(type.id, permission),
              grant?.within,
            ),
            body: request.body,
            accept: request.accept,
          }),
        (error) => access.forgetIfGone(error, entity),
      );
      return inertResponse(answer, PASSED_RESPONSE_HEADERS);
    },
  };
}

export type EntityService = ReturnType<typeof createEntityService>;
