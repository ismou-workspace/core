import {
  ENTITY_GRANT,
  type EntityGrantTarget,
  EntityGrantTargetSchema,
  type Permission,
  parseScope,
} from '@ismou-workspace/contracts';
import type Provider from 'oidc-provider';
import { z } from 'zod';
import type { AppConsentRepository } from '../consents/app-consent.repository';

/** What an account's access token stands for: the account, and what its app was granted. */
export interface AccountTokenGrant {
  accountId: string;
  /** The app the token was issued to (its client id). */
  appId: string;
  /** The token's scope: the permissions the account granted to the app. */
  permissions: Permission[];
  /** For an entity grant: the one entity the token reaches (see `ENTITY_GRANT`). */
  entity?: EntityGrantTarget;
  /** When the token expires. */
  expiresAt: Date;
}

/**
 * What an entity grant keeps in its access token (`extra`): the entity, and the account whose
 * consent to the app it rests on (the account itself, or the owner for a grant the core made for
 * a handling app).
 */
export const EntityGrantClaimsSchema = z.object({
  [ENTITY_GRANT.entityParam]: EntityGrantTargetSchema,
  consentOf: z.string().min(1),
});

export type EntityGrantClaims = z.infer<typeof EntityGrantClaimsSchema>;

export interface AccessTokenServiceOptions {
  provider: Provider;
  consents: Pick<AppConsentRepository, 'findPermissions'>;
}

const BEARER_PATTERN = /^Bearer\s+(\S+)$/i;

/** The token of an `Authorization: Bearer` header. */
export function readBearerToken(header: string | undefined): string | undefined {
  return header?.match(BEARER_PATTERN)?.[1];
}

/** The entity grant an access token carries, if it is one. */
export function entityGrantOf(token: { extra?: unknown }): EntityGrantClaims | undefined {
  const claims = EntityGrantClaimsSchema.safeParse(token.extra);
  return claims.success ? claims.data : undefined;
}

/** Access tokens the authorization server issued to enrolled apps, presented back to the core. */
export function createAccessTokenService({ provider, consents }: AccessTokenServiceOptions) {
  return {
    /**
     * The grant of a valid (known, unexpired) access token issued for an account. An entity
     * grant outlives the sign-in it came from, but no longer than the consent it rests on.
     */
    async findAccountToken(token: string): Promise<AccountTokenGrant | undefined> {
      const accessToken = await provider.AccessToken.find(token);
      if (!accessToken?.isValid || !accessToken.accountId || !accessToken.clientId) {
        return undefined;
      }
      const permissions = parseScope(accessToken.scope);
      const grant = {
        accountId: accessToken.accountId,
        appId: accessToken.clientId,
        permissions,
        expiresAt: new Date((accessToken.exp ?? 0) * 1000),
      };
      const entityGrant = entityGrantOf(accessToken);
      if (!entityGrant) return grant;
      const allowed: string[] = consents.findPermissions(entityGrant.consentOf, grant.appId);
      if (!permissions.every((permission) => allowed.includes(permission))) return undefined;
      return { ...grant, entity: entityGrant[ENTITY_GRANT.entityParam] };
    },

    /** The app a valid `client_credentials` token was issued to. */
    async findAppToken(token: string): Promise<string | undefined> {
      const clientToken = await provider.ClientCredentials.find(token);
      return clientToken?.isValid ? clientToken.clientId : undefined;
    },
  };
}

export type AccessTokenService = ReturnType<typeof createAccessTokenService>;
