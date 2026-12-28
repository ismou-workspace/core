import {
  type Account,
  APP_PROTOCOL_PATHS,
  allPermissions,
  closePermissions,
  type Entity,
  type EntityPointer,
  type EntityRef,
  type EntitySharing,
  type EntityTypeDefinition,
  fillPath,
  type GivenShareList,
  type InheritedShare,
  type ProviderEntity,
  ProviderEntitySchema,
  READ_PERMISSION,
  SHARE_PERMISSION,
  type ShareInput,
  typePermission,
} from '@ismou-workspace/contracts';
import type { Logger } from '@ismou-workspace/server-kit';
import { HTTPException } from 'hono/http-exception';
import type { RecordActivity } from '../activity/activity-log.service';
import { type EntityTypeService, typeLineageOf } from '../entity-types/entity-type.service';
import {
  type EntityAccessService,
  type EntityCaller,
  type Grant,
  inheritedPermissions,
  refuseEntityGrant,
  samePointer,
  type TypeProvider,
  unitePermissions,
} from './entity-access.service';
import type { EntityShareRepository } from './entity-share.repository';
import type { ProviderGateway } from './provider.gateway';

/** How many ancestors of an entity are read for the shares it inherits. */
const MAX_INHERITANCE_DEPTH = 16;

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
  /** Where a provider that could not tell an entity's ancestors is logged. */
  logger: Logger;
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
  logger,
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

  /** The entity as its provider answers its owner: inside the core only. */
  async function readAsOwner(
    caller: EntityCaller,
    type: EntityTypeDefinition,
    provider: TypeProvider,
    { ownerId, id }: EntityRef,
  ): Promise<ProviderEntity> {
    access.requireOwnerConsent(ownerId, provider, type, READ_PERMISSION, caller);
    return gateway.json(
      {
        appUrl: provider.app.url,
        path: fillPath(APP_PROTOCOL_PATHS.providedEntity, { type: type.id, entityId: id }),
        method: 'GET',
        token: await access.tokenFor(
          provider,
          caller,
          ownerId,
          typePermission(type.id, READ_PERMISSION),
          undefined,
        ),
      },
      ProviderEntitySchema,
    );
  }

  /** The entities `entity` lies in, nearest first, each read at the provider. */
  async function ancestorsOf(
    caller: EntityCaller,
    types: ReadonlyMap<string, EntityTypeDefinition>,
    { type, provider, entity }: Pick<ReturnType<typeof prepare>, 'type' | 'provider' | 'entity'>,
  ) {
    const found: { type: EntityTypeDefinition; ref: EntityRef; provided: ProviderEntity }[] = [];
    const seen = new Set([`${entity.type}:${entity.id}`]);
    let currentType = type;
    let current = await readAsOwner(caller, type, provider, entity);
    while (found.length < MAX_INHERITANCE_DEPTH && current.parentId && currentType.parent) {
      const parentType = types.get(currentType.parent);
      const key = `${currentType.parent}:${current.parentId}`;
      if (!parentType || seen.has(key)) break;
      seen.add(key);
      const ref: EntityRef = { ...entity, type: parentType.id, id: current.parentId };
      current = await readAsOwner(caller, parentType, provider, ref);
      currentType = parentType;
      found.push({ type: parentType, ref, provided: current });
    }
    return found;
  }

  /**
   * Who reaches the entity through one it lies in, without a share of their own on it: nearest
   * first, one line each. An ancestor's envelope shows only to who can open it. Empty when the
   * provider can't tell where the entity lies.
   */
  async function inheritedOf(caller: EntityCaller, prepared: ReturnType<typeof prepare>) {
    const { type, provider, entity } = prepared;
    const types = entityTypes.byId();
    const lineage = typeLineageOf(types, type);
    const direct = new Set(shares.listForEntity(entity).map(({ accountId }) => accountId));
    // Nothing to climb for when no share of the owner's there lies above this one.
    const above = shares
      .listForOwnerTypes(
        entity.providerId,
        entity.ownerId,
        lineage.map(({ id }) => id),
      )
      .some((share) => !samePointer(share.entity, entity) && !direct.has(share.accountId));
    if (!above) return [];

    let ancestors: Awaited<ReturnType<typeof ancestorsOf>>;
    try {
      ancestors = await ancestorsOf(caller, types, prepared);
    } catch (error) {
      logger.warn(
        { err: error, providerId: provider.app.id },
        'A provider could not tell what an entity lies in',
      );
      return [];
    }

    // Outermost first: what the caller opens above one ancestor, it opens in it too.
    const envelopes: (Entity | null)[] = [];
    let held: string[] = [];
    let heldVia: EntityPointer | null = null;
    let heldType: EntityTypeDefinition | undefined;
    for (const [index, ancestor] of [...ancestors.entries()].reverse()) {
      const owns = caller.accountId === entity.ownerId;
      const share = shares.find(ancestor.ref, caller.accountId);
      const passed = heldType ? inheritedPermissions(ancestor.type, heldType, held) : [];
      held = share ? unitePermissions(ancestor.type, passed, share.permissions) : passed;
      if (share) heldVia = { type: ancestor.type.id, id: ancestor.ref.id };
      heldType = ancestor.type;
      envelopes[index] =
        owns || held.includes(READ_PERMISSION)
          ? access.entityOf(ancestor.type, provider, entity.ownerId, ancestor.provided, {
              permissions: owns ? allPermissions(ancestor.type) : held,
              via: owns ? null : heldVia,
            })
          : null;
    }

    const inherited = new Map<string, { permissions: string[]; from: InheritedShare['from'] }>();
    for (const [index, ancestor] of ancestors.entries()) {
      for (const share of shares.listForEntity(ancestor.ref)) {
        if (direct.has(share.accountId)) continue;
        const permissions = inheritedPermissions(type, ancestor.type, share.permissions);
        if (!permissions.length) continue;
        const known = inherited.get(share.accountId);
        if (known) {
          known.permissions = unitePermissions(type, known.permissions, permissions);
          continue;
        }
        inherited.set(share.accountId, {
          permissions,
          from: { type: ancestor.type.id, id: ancestor.ref.id, entity: envelopes[index] ?? null },
        });
      }
    }
    return [...inherited].map(([accountId, share]) => ({ accountId, ...share }));
  }

  async function sharingOf(
    caller: EntityCaller,
    prepared: ReturnType<typeof prepare>,
    permissions: string[],
  ): Promise<EntitySharing> {
    const { entity } = prepared;
    const above = await inheritedOf(caller, prepared);
    const records = shares.listForEntity(entity);
    const ids = [
      entity.ownerId,
      ...above.map(({ accountId }) => accountId),
      ...records.flatMap(({ accountId, grantedBy }) =>
        grantedBy ? [accountId, grantedBy] : [accountId],
      ),
    ];
    const accounts = new Map(
      findAccounts([...new Set(ids)]).map((account) => [account.id, account]),
    );
    return {
      owner: accounts.get(entity.ownerId) ?? null,
      inherited: above.flatMap(({ accountId, ...share }) => {
        const account = accounts.get(accountId);
        return account ? [{ account, ...share }] : [];
      }),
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
    /**
     * Whether the account may read the entity now: its owner, or through a share on it or on
     * something it lies in; never while the owner no longer allows the provider.
     */
    async canRead(accountId: string, ref: EntityRef): Promise<boolean> {
      const types = entityTypes.byId();
      const type = types.get(ref.type);
      const provider =
        type && access.providersOf(type).find(({ app }) => app.id === ref.providerId);
      if (!type || !provider) return false;
      if (
        !access.ownerAllows(ref.ownerId, provider.app.id, typePermission(type.id, READ_PERMISSION))
      ) {
        return false;
      }
      if (accountId === ref.ownerId) return true;
      if (shares.find(ref, accountId)?.permissions.includes(READ_PERMISSION)) return true;
      const caller: EntityCaller = { accountId, appId: ref.providerId, scope: [] };
      try {
        const ancestors = await ancestorsOf(caller, types, { type, provider, entity: ref });
        return ancestors.some((ancestor) => {
          const share = shares.find(ancestor.ref, accountId);
          return (
            share !== undefined &&
            inheritedPermissions(type, ancestor.type, share.permissions).includes(READ_PERMISSION)
          );
        });
      } catch (error) {
        logger.warn(
          { err: error, providerId: provider.app.id },
          'A provider could not tell what an entity lies in',
        );
        return false;
      }
    },

    /**
     * The caller's own entities of the type it shared, from every provider, latest share first,
     * and with whom. From the core's shares alone: no provider is asked.
     */
    given(caller: EntityCaller, typeId: string): GivenShareList['shares'] {
      refuseEntityGrant(caller);
      const type = entityTypes.byId().get(typeId);
      if (!type) throw new HTTPException(404, { message: `No entity type \`${typeId}\`.` });
      access.requireScope(caller, type, READ_PERMISSION);
      const records = shares.listForOwner(caller.accountId, type.id);
      const accounts = new Map(
        findAccounts([...new Set(records.map(({ accountId }) => accountId))]).map((account) => [
          account.id,
          account,
        ]),
      );
      const byEntity = new Map<string, GivenShareList['shares'][number]>();
      for (const { entity, accountId } of records) {
        const account = accounts.get(accountId);
        if (!account) continue;
        const key = JSON.stringify([entity.providerId, entity.id]);
        const known = byEntity.get(key);
        if (known) known.accounts.push(account);
        else byEntity.set(key, { entity, accounts: [account] });
      }
      return [...byEntity.values()];
    },

    /** Who reaches the entity, for anyone reaching it. */
    async list(
      caller: EntityCaller,
      typeId: string,
      ref: Omit<EntityRef, 'type'>,
      via: EntityPointer | undefined,
    ): Promise<EntitySharing> {
      refuseEntityGrant(caller);
      const prepared = prepare(caller, typeId, ref, via, READ_PERMISSION);
      const { permissions } = await confirmedHolding(caller, prepared, [READ_PERMISSION]);
      return sharingOf(caller, prepared, permissions);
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
      return sharingOf(caller, prepared, held);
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
