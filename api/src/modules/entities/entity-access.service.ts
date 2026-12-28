import {
  allPermissions,
  appEndpoint,
  type Entity,
  type EntityAccess,
  type EntityGrantTarget,
  type EntityPointer,
  type EntityRef,
  type EntityTypeDefinition,
  operationPermission,
  PROVIDER_TOKEN_TYPE,
  type ProvidedType,
  type ProviderEntity,
  type ProviderEntityList,
  type ProviderSummary,
  permissionChain,
  READ_PERMISSION,
  type TypePermission,
  typePermission,
} from '@ismou-workspace/contracts';
import type { EnrolledApp } from '@ismou-workspace/core-contracts';
import type { Logger } from '@ismou-workspace/server-kit';
import { HTTPException } from 'hono/http-exception';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import type { AppService } from '../apps/app.service';
import { ARTEMIS_APP_ID } from '../artemis/platform';
import type { AppConsentRepository } from '../consents/app-consent.repository';
import { typeLineageOf } from '../entity-types/entity-type.service';
import type { TokenSigner } from '../oidc/token-signer.service';
import type { EntityShareRepository } from './entity-share.repository';
import { ProviderRequestError } from './provider.gateway';

/** A provider token serves one call, right away. */
const PROVIDER_TOKEN_TTL_MS = 60 * 1000;

/** Refusals of a provider that are about the request itself: the consumer sees them as they are. */
const RELAYED_STATUSES = [400, 403, 404, 409, 413, 415, 422] as const;

/** A provider's word that the entity it was asked about no longer exists. */
export const isGone = (error: unknown) =>
  error instanceof ProviderRequestError && error.status === 410;

/** An account, through a consumer app, acting on entities. */
export interface EntityCaller {
  accountId: string;
  /** The consumer app: the token's client. */
  appId: string;
  /** The token's scope, as far as the account holds it. */
  scope: readonly string[];
  /** An entity grant's entity: the only one the caller reaches. */
  entity?: EntityGrantTarget | null;
}

/** An app providing a type, and what it implements of it. */
export interface TypeProvider {
  app: EnrolledApp;
  provided: ProvidedType;
}

/** A share the caller acts through: the shared entity, and what it gives on the target. */
export interface Grant {
  /** The shared entity (the target itself, or an ancestor): the provider token's `within`. */
  within: EntityPointer;
  /** The share's permissions as they apply to the target's type. */
  permissions: string[];
}

/** What a provider's list said of the owner's own: where it only reads. */
export type ProviderSource = Pick<ProviderEntityList, 'writable' | 'places'>;

/** What the caller reaches of one entity. */
export interface Reach {
  access: EntityAccess;
  /** Its shares, the one on the entity itself first; none for the owner. */
  grants: Grant[];
}

/**
 * The permissions of `type` a share of an entity of `sharedType` gives (the same type, or an
 * ancestor's): they inherit by name, and only whole, everything they build on included.
 */
export function inheritedPermissions(
  type: EntityTypeDefinition,
  sharedType: EntityTypeDefinition,
  permissions: readonly string[],
): string[] {
  if (type.id === sharedType.id) return [...permissions];
  const held = new Set(permissions);
  return allPermissions(type).filter((permission) =>
    permissionChain(type, permission).every((link) => held.has(link)),
  );
}

/** Two sets of permissions together, in the type's order. */
export function unitePermissions(
  type: EntityTypeDefinition,
  ...sets: readonly (readonly string[])[]
): string[] {
  return allPermissions(type).filter((permission) => sets.some((set) => set.includes(permission)));
}

export const samePointer = (left: EntityPointer, right: EntityPointer) =>
  left.type === right.type && left.id === right.id;

const sameEntity = (left: EntityRef, right: EntityRef) =>
  samePointer(left, right) &&
  left.providerId === right.providerId &&
  left.ownerId === right.ownerId;

/**
 * An entity grant reaches its entity only, through the share it was granted through: the share
 * it names (`via`) when it names one, a 403 for any other entity or share.
 */
function grantedVia(
  granted: EntityGrantTarget,
  ref: EntityRef,
  via: EntityPointer | undefined,
): EntityPointer | undefined {
  const sameVia = !via || (granted.via !== null && samePointer(via, granted.via));
  if (!sameEntity(granted, ref) || !sameVia) {
    throw new HTTPException(403, { message: 'An entity grant reaches its entity only.' });
  }
  return granted.via ?? undefined;
}

/** Lists, creations and shares are beyond an entity grant: it reaches one entity. */
export function refuseEntityGrant(caller: EntityCaller) {
  if (caller.entity) {
    throw new HTTPException(403, { message: 'An entity grant reaches its entity only.' });
  }
}

export interface EntityAccessServiceOptions {
  appService: Pick<AppService, 'list'>;
  consents: Pick<AppConsentRepository, 'findPermissions'>;
  shares: EntityShareRepository;
  /** A share was dropped: its account and the owner hear of it (live updates). */
  shareChanged: (entity: EntityRef, accountId: string) => void;
  signer: Pick<TokenSigner, 'sign'>;
  /** Where a provider that failed is logged. */
  logger: Logger;
}

/**
 * Who may do what to which entity (see docs/architecture/entities/permissions-and-sharing.md):
 * the consumer app's scope, the owner or a share, the owner's consent to the provider. Shared
 * by the broker and the shares.
 */
export function createEntityAccessService({
  appService,
  consents,
  shares,
  shareChanged,
  signer,
  logger,
}: EntityAccessServiceOptions) {
  /** The entity is gone: its shares go, and those it was shared with hear of it. */
  function forget(ref: EntityRef) {
    for (const accountId of shares.deleteForEntity(ref)) shareChanged(ref, accountId);
  }

  /** The permission an operation needs; a 404 when the type has no such operation. */
  function permissionFor(type: EntityTypeDefinition, operation: string): string {
    const permission = operationPermission(type, operation);
    if (!permission) {
      throw new HTTPException(404, {
        message: `\`${type.id}\` has no operation \`${operation}\`.`,
      });
    }
    return permission;
  }

  /** The consumer app must have been allowed the permission (its token's scope). */
  function requireScope(caller: EntityCaller, type: EntityTypeDefinition, permission: string) {
    const scope = typePermission(type.id, permission);
    if (!caller.scope.includes(scope)) {
      throw new HTTPException(403, { message: `Missing permission: ${scope}.` });
    }
  }

  function providersOf(type: EntityTypeDefinition): TypeProvider[] {
    return appService.list().flatMap((app) => {
      const provided = app.provides[type.id];
      return provided ? [{ app, provided }] : [];
    });
  }

  /** A provider of the type implementing the operation; a 404 otherwise. */
  function getProvider(
    type: EntityTypeDefinition,
    providerId: string,
    operation: string,
  ): TypeProvider {
    const provider = providersOf(type).find(({ app }) => app.id === providerId);
    if (!provider) throw new HTTPException(404, { message: 'No such provider.' });
    if (!provider.provided.operations.includes(operation)) {
      throw new HTTPException(404, {
        message: `${provider.app.name} does not implement \`${operation}\` for \`${type.id}\`.`,
      });
    }
    return provider;
  }

  /** Whether the owner's consent to the provider holds the permission. */
  function ownerAllows(ownerId: string, providerId: string, permission: TypePermission): boolean {
    return (consents.findPermissions(ownerId, providerId) as string[]).includes(permission);
  }

  /**
   * Artemis acting for the owner: part of the platform, it needs no consent of theirs to reach
   * their own entities.
   */
  const actsForOwner = (caller: EntityCaller | undefined, ownerId: string) =>
    caller?.appId === ARTEMIS_APP_ID && caller.accountId === ownerId;

  /**
   * The core calls a provider for an owner only while the owner allows it: otherwise its
   * entities there are out of reach, for the owner and every account they are shared with.
   */
  function requireOwnerConsent(
    ownerId: string,
    { app }: TypeProvider,
    type: EntityTypeDefinition,
    permission: string,
    caller?: EntityCaller,
  ) {
    if (actsForOwner(caller, ownerId)) return;
    if (!ownerAllows(ownerId, app.id, typePermission(type.id, permission))) {
      throw new HTTPException(409, {
        message: `The owner does not allow ${app.name} to do this (${typePermission(type.id, permission)}).`,
      });
    }
  }

  /**
   * What the caller reaches of the entity: everything for its owner; otherwise the union of a
   * share of the entity itself and of the share `via` names (the entity or an ancestor, at the
   * same provider and owner). A 404 when it reaches nothing. An entity grant reaches its own
   * entity only, through its own `via`: still as far as the account does now.
   */
  function reach(
    caller: EntityCaller,
    types: ReadonlyMap<string, EntityTypeDefinition>,
    type: EntityTypeDefinition,
    ref: EntityRef,
    requestedVia: EntityPointer | undefined,
  ): Reach {
    const via = caller.entity ? grantedVia(caller.entity, ref, requestedVia) : requestedVia;
    if (caller.accountId === ref.ownerId) {
      return { access: { permissions: allPermissions(type), via: null }, grants: [] };
    }
    const itself: EntityPointer = { type: type.id, id: ref.id };
    const grants: Grant[] = [];
    const direct = shares.find(ref, caller.accountId);
    if (direct) grants.push({ within: itself, permissions: direct.permissions });
    if (via && !samePointer(via, itself)) {
      const sharedType = typeLineageOf(types, type).find((candidate) => candidate.id === via.type);
      if (!sharedType) {
        throw new HTTPException(400, {
          message: '`via` names neither the entity nor one of its ancestors.',
        });
      }
      const share = shares.find({ ...ref, type: via.type, id: via.id }, caller.accountId);
      if (share) {
        grants.push({
          within: via,
          permissions: inheritedPermissions(type, sharedType, share.permissions),
        });
      }
    }
    if (!grants.length) throw new HTTPException(404, { message: 'Not found.' });
    return {
      access: {
        permissions: unitePermissions(type, ...grants.map((grant) => grant.permissions)),
        via: (grants.find((grant) => grant.within === via) ?? grants[0])?.within ?? null,
      },
      grants,
    };
  }

  /**
   * The share a call needing `permission` goes through (`undefined` for the owner), the
   * narrowest first: a share of the entity itself never leaves it. A 403 when none holds it.
   */
  function grantFor({ grants }: Reach, permission: string): Grant | undefined {
    // The owner holds everything, through no share.
    if (!grants.length) return undefined;
    const grant = grants.find((candidate) => candidate.permissions.includes(permission));
    if (!grant) throw new HTTPException(403, { message: `You may not ${permission} this entity.` });
    return grant;
  }

  return {
    permissionFor,
    requireScope,
    providersOf,
    getProvider,
    ownerAllows,
    actsForOwner,
    requireOwnerConsent,
    reach,
    grantFor,

    /** The token of one call: for the provider alone, one permission, the owner's entities. */
    tokenFor(
      { app }: TypeProvider,
      caller: EntityCaller,
      ownerId: string,
      permission: TypePermission,
      within: EntityPointer | undefined,
    ): Promise<string> {
      return signer.sign(
        PROVIDER_TOKEN_TYPE,
        app.id,
        {
          sub: ownerId,
          client_id: caller.appId,
          scope: permission,
          ...(caller.accountId !== ownerId && { act: { sub: caller.accountId } }),
          ...(within && { within }),
        },
        PROVIDER_TOKEN_TTL_MS,
      );
    },

    /**
     * A provider answering 410 says the entity no longer exists (a 404 may only mean "not
     * within the share", or be about something else): its shares go.
     */
    forgetIfGone(error: unknown, ref: EntityRef) {
      if (isGone(error)) forget(ref);
    },

    forget,

    /** An app's failure (a provider's, a handler's), as the consumer sees it: its refusals, or a 502. */
    failure({ app }: Pick<TypeProvider, 'app'>, error: unknown): HTTPException {
      if (!(error instanceof ProviderRequestError)) throw error;
      // Gone or never there, the consumer finds nothing either way.
      if (isGone(error)) return new HTTPException(404, { message: error.message });
      const { status } = error;
      if (status !== undefined && (RELAYED_STATUSES as readonly number[]).includes(status)) {
        return new HTTPException(status as ContentfulStatusCode, { message: error.message });
      }
      logger.warn({ err: error, providerId: app.id, status }, 'A provider failed');
      return new HTTPException(502, { message: `${app.name} could not answer.` });
    },

    summaryOf(
      { app, provided }: TypeProvider,
      caller: EntityCaller,
      type: EntityTypeDefinition,
      available: boolean,
    ): ProviderSummary {
      // How the app shows as this type's provider ("Google Drive"); the app itself otherwise.
      const presentation = app.providers[type.id];
      return {
        id: app.id,
        name: presentation?.name ?? app.name,
        url: app.url,
        iconUrl: presentation?.icon ? appEndpoint(app.url, presentation.icon) : app.iconUrl,
        operations: provided.operations,
        available,
        // It stores the caller's own entities: the caller allowed it to list them.
        external: false,
        active: true,
        writable: true,
        consented:
          actsForOwner(caller, caller.accountId) ||
          ownerAllows(
            caller.accountId,
            app.id,
            typePermission(type.id, permissionFor(type, 'list')),
          ),
      };
    },

    /** The envelope of what a provider answered for an owner. */
    entityOf(
      type: EntityTypeDefinition,
      { app }: TypeProvider,
      ownerId: string,
      { parentId, ...entity }: ProviderEntity,
      access: EntityAccess,
      source: ProviderSource = {},
    ): Entity {
      // Whatever the account's rights, what the provider can't write is only read.
      const readOnly =
        entity.writable === false ||
        source.writable === false ||
        source.places?.some((place) => place.id === entity.place && !place.writable) === true;
      return {
        type: type.id,
        providerId: app.id,
        ownerId,
        id: entity.id,
        parent: parentId !== null && type.parent ? { type: type.parent, id: parentId } : null,
        url: entity.url,
        createdAt: entity.createdAt,
        updatedAt: entity.updatedAt,
        data: entity.data,
        place: entity.place ?? null,
        access: readOnly
          ? {
              ...access,
              permissions: access.permissions.filter((name) => name === READ_PERMISSION),
            }
          : access,
      };
    },
  };
}

export type EntityAccessService = ReturnType<typeof createEntityAccessService>;
