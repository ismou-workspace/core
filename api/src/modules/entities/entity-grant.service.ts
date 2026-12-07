import {
  ENTITY_GRANT,
  type EntityGrantTarget,
  EntityGrantTargetSchema,
  formatScope,
  isTypePermission,
  parseScope,
  parseTypePermission,
  type TypePermission,
} from '@ismou-workspace/contracts';
import { HTTPException } from 'hono/http-exception';
import type Provider from 'oidc-provider';
import { errors, type TokenEndpointGrantContext } from 'oidc-provider';
import type { EntityTypeService } from '../entity-types/entity-type.service';
import { type EntityGrantClaims, entityGrantOf } from '../oidc/access-token.service';
import type { EntityAccessService } from './entity-access.service';

/** The token request's parameters of an entity grant (RFC 8693), beyond `grant_type`. */
export const ENTITY_GRANT_PARAMETERS = [
  'subject_token',
  'subject_token_type',
  'requested_token_type',
  'scope',
  ENTITY_GRANT.entityParam,
] as const;

/** An access token limited to one entity, and when it expires. */
export interface IssuedEntityGrant {
  accessToken: string;
  expiresAt: Date;
}

export interface EntityGrantRequest {
  /** The account the grant acts for (its `sub`). */
  accountId: string;
  /** The app receiving it (its client). */
  appId: string;
  /** Type permissions of the entity's type. */
  permissions: readonly TypePermission[];
  target: EntityGrantTarget;
  /** The account whose consent to the app the grant rests on: revoking it ends the grant. */
  consentOf: string;
}

export interface EntityGrantServiceOptions {
  provider: Provider;
  /** The resource server every grant is for (`coreApiResource`). */
  apiResource: string;
  entityTypes: Pick<EntityTypeService, 'byId'>;
  access: Pick<EntityAccessService, 'reach' | 'providersOf'>;
  /** Native clients get no entity grant: they hold no entity work of their own. */
  isNativeClient: (clientId: string) => boolean;
}

/**
 * Entity grants (see docs/architecture/entities/entity-grants.md): access tokens of an app for an
 * account, limited to one entity and a few of its type's permissions, lasting `ENTITY_GRANT`'s
 * time. Apps get them by token exchange (RFC 8693) for an account's access token they hold; the
 * core makes them for the apps handling a `server` action. Unlike sign-in tokens, they belong to
 * no OIDC grant: signing out leaves them be, revoking the app or the consent ends them.
 */
export function createEntityGrantService({
  provider,
  apiResource,
  entityTypes,
  access,
  isNativeClient,
}: EntityGrantServiceOptions) {
  /**
   * The account must reach the entity with every permission now (as its owner, or through the
   * target's share), at a provider of its type. Throws an `HTTPException` otherwise.
   */
  function check({ accountId, appId, target, permissions }: EntityGrantRequest) {
    const types = entityTypes.byId();
    const type = types.get(target.type);
    if (!type) throw new HTTPException(404, { message: `No entity type \`${target.type}\`.` });
    const names = permissions.map((permission) => {
      const parsed = parseTypePermission(permission);
      if (parsed.type !== type.id || !Object.hasOwn(type.permissions, parsed.permission)) {
        throw new HTTPException(400, {
          message: `\`${permission}\` is not a permission of the entity.`,
        });
      }
      return parsed.permission;
    });
    if (!access.providersOf(type).some(({ app }) => app.id === target.providerId)) {
      throw new HTTPException(404, { message: 'No such provider.' });
    }
    const caller = { accountId, appId, scope: permissions, entity: null };
    const reach = access.reach(caller, types, type, target, target.via ?? undefined);
    const missing = names.filter((name) => !reach.access.permissions.includes(name));
    if (missing.length) {
      throw new HTTPException(403, { message: `You may not ${missing.join(', ')} this entity.` });
    }
  }

  /** Stores the grant's access token: for the core's API, bound to the account, app and entity. */
  async function issue(request: EntityGrantRequest): Promise<IssuedEntityGrant> {
    const client = await provider.Client.find(request.appId);
    if (!client) throw new HTTPException(404, { message: 'This app is not enrolled.' });
    const extra: EntityGrantClaims = {
      [ENTITY_GRANT.entityParam]: request.target,
      consentOf: request.consentOf,
    };
    const scope = formatScope(request.permissions);
    // A grant of its own, not the sign-in's: signing out revokes that one's tokens, not this.
    const grant = new provider.Grant({ accountId: request.accountId, clientId: client.clientId });
    grant.addResourceScope(apiResource, scope);
    const token = new provider.AccessToken({
      client,
      accountId: request.accountId,
      grantId: await grant.save(),
      gty: ENTITY_GRANT.grantType,
      scope,
      expiresIn: ENTITY_GRANT.ttlSeconds,
      extra,
    });
    token.setAudience(apiResource);
    const accessToken = await token.save();
    return { accessToken, expiresAt: new Date((token.exp ?? 0) * 1000) };
  }

  /** A string parameter of the token request. */
  const parameter = (context: TokenEndpointGrantContext, name: string) => {
    const value = context.oidc.params[name];
    return typeof value === 'string' ? value : undefined;
  };

  function targetOf(context: TokenEndpointGrantContext): EntityGrantTarget {
    const value = parameter(context, ENTITY_GRANT.entityParam);
    let json: unknown;
    try {
      json = value === undefined ? undefined : JSON.parse(value);
    } catch {
      json = undefined;
    }
    const target = EntityGrantTargetSchema.safeParse(json);
    if (!target.success) {
      throw new errors.InvalidRequest(`\`${ENTITY_GRANT.entityParam}\` must name an entity.`);
    }
    return target.data;
  }

  return {
    issue,

    /**
     * The token endpoint's handler of `ENTITY_GRANT.grantType` (RFC 8693): an app exchanges an
     * account's access token it holds for a grant of one entity, with permissions that token's
     * scope holds and the account holds on the entity now.
     */
    async exchange(context: TokenEndpointGrantContext) {
      const { client } = context.oidc;
      if (isNativeClient(client.clientId)) {
        throw new errors.UnauthorizedClient('Native clients get no entity grant.');
      }
      if (parameter(context, 'subject_token_type') !== ENTITY_GRANT.tokenType) {
        throw new errors.InvalidRequest('`subject_token_type` must be an access token.');
      }
      const requested = parameter(context, 'requested_token_type');
      if (requested !== undefined && requested !== ENTITY_GRANT.tokenType) {
        throw new errors.InvalidRequest('Only an access token is issued.');
      }
      const subject = await provider.AccessToken.find(parameter(context, 'subject_token') ?? '');
      if (
        !subject?.isValid ||
        !subject.accountId ||
        subject.clientId !== client.clientId ||
        entityGrantOf(subject)
      ) {
        throw new errors.InvalidRequest(
          'The subject token must be an access token this app holds for an account.',
        );
      }
      const target = targetOf(context);
      const scope = parseScope(parameter(context, 'scope'));
      const permissions = scope.filter(isTypePermission);
      if (!permissions.length || permissions.length !== scope.length) {
        throw new errors.InvalidScope(
          'Ask for permissions of the entity’s type.',
          formatScope(scope),
        );
      }
      const held = parseScope(subject.scope);
      if (!permissions.every((permission) => held.includes(permission))) {
        throw new errors.InvalidScope(
          'The subject token does not hold every permission asked.',
          formatScope(permissions),
        );
      }
      const request: EntityGrantRequest = {
        accountId: subject.accountId,
        appId: client.clientId,
        permissions,
        target,
        consentOf: subject.accountId,
      };
      try {
        check(request);
      } catch (error) {
        if (error instanceof HTTPException) throw new errors.InvalidTarget(error.message);
        throw error;
      }
      const { accessToken, expiresAt } = await issue(request);
      context.body = {
        access_token: accessToken,
        issued_token_type: ENTITY_GRANT.tokenType,
        token_type: 'Bearer',
        expires_in: Math.max(0, Math.round((expiresAt.getTime() - Date.now()) / 1000)),
        scope: formatScope(permissions),
      };
    },
  };
}

export type EntityGrantService = ReturnType<typeof createEntityGrantService>;
