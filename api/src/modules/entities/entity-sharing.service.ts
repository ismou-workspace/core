import {
  type Account,
  APP_PROTOCOL_PATHS,
  closePermissions,
  type EntityPointer,
  type EntityRef,
  type EntitySharing,
  type EntityTypeDefinition,
  fillPath,
  ProviderEntitySchema,
  READ_PERMISSION,
  SHARE_PERMISSION,
  type ShareInput,
  typePermission,
} from '@ismou-workspace/contracts';
import { HTTPException } from 'hono/http-exception';
import type { RecordActivity } from '../activity/activity-log.service';
import type { EntityTypeService } from '../entity-types/entity-type.service';
import {
  type EntityAccessService,
  type EntityCaller,
  type Grant,
  refuseEntityGrant,
  samePointer,
} from './entity-access.service';
import type { EntityShareRepository } from './entity-share.repository';
import type { ProviderGateway } from './provider.gateway';

const isSubsetOf = (subset: readonly string[], set: readonly string[]) =>
  subset.every((value) => set.includes(value));

export interface EntitySharingServiceOptions {
  entityTypes: Pick<EntityTypeService, 'byId'>;
  access: EntityAccessService;
  shares: EntityShareRepository;
  gateway: ProviderGateway;
  /** Resolves accounts (deleted ones are simply missing). */
  findAccounts: (ids: readonly string[]) => Account[];
  /** Writes to the activity log (never throws). */
  recordActivity: RecordActivity;
  /** A share was given, changed or taken: its account and the owner hear of it (live updates). */
  shareChanged: (entity: EntityRef, accountId: string) => void;
  now?: () => Date;
}

/**
 * The shares of entities (see docs/architecture/entities/permissions-and-sharing.md): who
 * reaches an entity, granting and removing shares with no more than one holds, leaving.
 */
export function createEntitySharingService({
  entityTypes,
  access,
  shares,
  gateway,
  findAccounts,
  recordActivity,
  shareChanged,
  now = () => new Date(),
}: EntitySharingServiceOptions) {
  /** The type, the entity and what the caller reaches of it, for a call needing `permission`. */
  function prepare(
    caller: EntityCaller,
    typeId: string,
    ref: Omit<EntityRef, 'type'>,
    via: EntityPointer | undefined,
    permission: string,
  ) {
    const types = entityTypes.byId();
    const type = types.get(typeId);
    if (!type) throw new HTTPException(404, { message: `No entity type \`${typeId}\`.` });
    access.requireScope(caller, type, permission);
    const provider = access.getProvider(type, ref.providerId, 'read');
    const entity: EntityRef = { ...ref, type: type.id };
    const reach = access.reach(caller, types, type, entity, via);
    const grant = access.grantFor(reach, permission);
    return { type, provider, entity, reach, grant };
  }

  /**
   * Reads the entity at its provider, as its owner, within the caller's share: it exists, and
   * lies within what the share reaches (the core can't tell an ancestor's share from another).
   */
  async function verify(
    caller: EntityCaller,
    { type, provider, entity }: ReturnType<typeof prepare>,
    grant: Grant | undefined,
  ) {
    access.requireOwnerConsent(entity.ownerId, provider, type, READ_PERMISSION, caller);
    try {
      await gateway.json(
        {
          appUrl: provider.app.url,
          path: fillPath(APP_PROTOCOL_PATHS.providedEntity, { type: type.id, entityId: entity.id }),
          method: 'GET',
          token: await access.tokenFor(
            provider,
            caller,
            entity.ownerId,
            typePermission(type.id, READ_PERMISSION),
            grant?.within,
          ),
        },
        ProviderEntitySchema,
      );
    } catch (error) {
      access.forgetIfGone(error, entity);
      throw access.failure(provider, error);
    }
  }

  /**
   * The caller's share of an ancestor (`via`), when its access counts one. The core keeps no
   * tree: that share counts only once the provider says the entity lies within it (`verify`).
   */
  function ancestorGrantOf({ entity, reach }: ReturnType<typeof prepare>): Grant | undefined {
    const itself = { type: entity.type, id: entity.id };
    return reach.grants.find(({ within }) => !samePointer(within, itself));
  }

  /**
   * What the caller holds for a call needing `needed`, and whether the provider confirmed the
   * entity exists. Its owner holds everything. A share of the entity itself is enough when it
   * holds all of `needed`: an ancestor's (`via`, perhaps stale) then plays no part. Otherwise the
   * ancestor's counts once the provider confirms the entity lies within it.
   */
  async function confirmedHolding(
    caller: EntityCaller,
    prepared: ReturnType<typeof prepare>,
    needed: readonly string[],
  ): Promise<{ permissions: string[]; confirmed: boolean }> {
    const { entity, reach } = prepared;
    if (!reach.grants.length) return { permissions: reach.access.permissions, confirmed: false };
    const itself = { type: entity.type, id: entity.id };
    const direct = reach.grants.find(({ within }) => samePointer(within, itself));
    if (direct && isSubsetOf(needed, direct.permissions)) {
      return { permissions: direct.permissions, confirmed: false };
    }
    const ancestorGrant = ancestorGrantOf(prepared);
    if (!ancestorGrant) return { permissions: direct?.permissions ?? [], confirmed: false };
    await verify(caller, prepared, ancestorGrant);
    return { permissions: reach.access.permissions, confirmed: true };
  }

  function sharingOf(entity: EntityRef, permissions: string[]): EntitySharing {
    const records = shares.listForEntity(entity);
    const ids = [
      entity.ownerId,
      ...records.flatMap(({ accountId, grantedBy }) =>
        grantedBy ? [accountId, grantedBy] : [accountId],
      ),
    ];
    const accounts = new Map(
      findAccounts([...new Set(ids)]).map((account) => [account.id, account]),
    );
    return {
      owner: accounts.get(entity.ownerId) ?? null,
      shares: records.flatMap(({ accountId, permissions, grantedBy, grantedAt }) => {
        const account = accounts.get(accountId);
        return account
          ? [
              {
                account,
                permissions,
                grantedBy: (grantedBy && accounts.get(grantedBy)) || null,
                grantedAt: grantedAt.toISOString(),
              },
            ]
          : [];
      }),
      permissions,
    };
  }

  /** The permissions asked for, completed; a 400 for a name the type doesn't have. */
  function completed(type: EntityTypeDefinition, permissions: readonly string[]): string[] {
    const unknown = permissions.filter((name) => !Object.hasOwn(type.permissions, name));
    if (unknown.length) {
      throw new HTTPException(400, {
        message: `\`${type.id}\` has no permission ${unknown.map((name) => `\`${name}\``).join(', ')}.`,
      });
    }
    return closePermissions(type, permissions);
  }

  return {
    /** Who reaches the entity directly, for anyone reaching it. */
    async list(
      caller: EntityCaller,
      typeId: string,
      ref: Omit<EntityRef, 'type'>,
      via: EntityPointer | undefined,
    ): Promise<EntitySharing> {
      refuseEntityGrant(caller);
      const prepared = prepare(caller, typeId, ref, via, READ_PERMISSION);
      const { permissions } = await confirmedHolding(caller, prepared, [READ_PERMISSION]);
      return sharingOf(prepared.entity, permissions);
    },

    /**
     * Grants `accountId` a share of the entity, or changes it: the caller holds `share`, every
     * permission it grants, and every permission the share held before. The owner is never a
     * target, nor the caller itself.
     */
    async grant(
      caller: EntityCaller,
      typeId: string,
      ref: Omit<EntityRef, 'type'>,
      accountId: string,
      via: EntityPointer | undefined,
      input: ShareInput,
    ): Promise<EntitySharing> {
      refuseEntityGrant(caller);
      const prepared = prepare(caller, typeId, ref, via, SHARE_PERMISSION);
      const { type, entity, grant } = prepared;
      if (accountId === entity.ownerId) {
        throw new HTTPException(400, { message: 'The owner holds every permission already.' });
      }
      if (accountId === caller.accountId) {
        throw new HTTPException(403, { message: 'You cannot change your own share.' });
      }
      if (!findAccounts([accountId]).length) {
        throw new HTTPException(404, { message: 'Account not found.' });
      }
      const permissions = completed(type, input.permissions);
      const existing = shares.find(entity, accountId);
      const needed = [SHARE_PERMISSION, ...permissions, ...(existing?.permissions ?? [])];
      const { permissions: held, confirmed } = await confirmedHolding(caller, prepared, needed);
      if (!isSubsetOf(permissions, held)) {
        throw new HTTPException(403, { message: 'You can only share permissions you hold.' });
      }
      if (existing && !isSubsetOf(existing.permissions, held)) {
        throw new HTTPException(403, {
          message: 'This share holds permissions you do not: only who holds them changes it.',
        });
      }
      // The provider has confirmed nothing yet (the owner, or the entity's own share): the
      // entity must exist before anyone gets a share of it.
      if (!confirmed) await verify(caller, prepared, grant);
      shares.replace({
        entity,
        accountId,
        permissions,
        grantedBy: caller.accountId,
        grantedAt: now(),
      });
      shareChanged(entity, accountId);
      recordActivity({
        action: 'entity:shared',
        accountId: caller.accountId,
        appId: caller.appId,
        details: {
          type: type.id,
          providerId: entity.providerId,
          entityId: entity.id,
          accountId,
          permissions,
        },
      });
      return sharingOf(entity, held);
    },

    /**
     * Removes `accountId`'s share: the caller holds `share` and every permission of it, or it is
     * the caller's own share (leaving).
     */
    async remove(
      caller: EntityCaller,
      typeId: string,
      ref: Omit<EntityRef, 'type'>,
      accountId: string,
      via: EntityPointer | undefined,
    ) {
      refuseEntityGrant(caller);
      const types = entityTypes.byId();
      const type = types.get(typeId);
      if (!type) throw new HTTPException(404, { message: `No entity type \`${typeId}\`.` });
      const entity: EntityRef = { ...ref, type: type.id };
      let prepared: ReturnType<typeof prepare> | undefined;
      if (accountId === caller.accountId) {
        // Leaving needs no share permission: only the app acting on the type.
        access.requireScope(caller, type, READ_PERMISSION);
      } else {
        prepared = prepare(caller, typeId, ref, via, SHARE_PERMISSION);
      }
      const existing = shares.find(entity, accountId);
      if (!existing) throw new HTTPException(404, { message: 'No such share.' });
      if (prepared) {
        const needed = [SHARE_PERMISSION, ...existing.permissions];
        const { permissions: held } = await confirmedHolding(caller, prepared, needed);
        if (!isSubsetOf(needed, held)) {
          throw new HTTPException(403, {
            message: 'This share holds permissions you do not: only who holds them removes it.',
          });
        }
      }
      shares.delete(entity, accountId);
      shareChanged(entity, accountId);
      recordActivity({
        action: 'entity:unshared',
        accountId: caller.accountId,
        appId: caller.appId,
        details: { type: type.id, providerId: entity.providerId, entityId: entity.id, accountId },
      });
    },
  };
}

export type EntitySharingService = ReturnType<typeof createEntitySharingService>;
