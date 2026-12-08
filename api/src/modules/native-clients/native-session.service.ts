import { randomUUID } from 'node:crypto';
import {
  type DelegablePermission,
  expandPermissions,
  formatScope,
  intersectPermissions,
  NATIVE_SESSION,
  OPENID_SCOPE,
} from '@ismou-workspace/contracts';
import type { AccountWithPermissions } from '@ismou-workspace/core-contracts';
import { type Logger, randomToken, sha256 } from '@ismou-workspace/server-kit';
import type Provider from 'oidc-provider';
import { errors, type TokenEndpointGrantContext } from 'oidc-provider';
import { type AccountService, holdsPermission } from '../accounts/account.service';
import type { RegisteredApp } from '../apps/app.repository';
import type { AppService } from '../apps/app.service';
import type { AppConsentRepository } from '../consents/app-consent.repository';
import type { EntityTypeService } from '../entity-types/entity-type.service';
import { entityGrantOf } from '../oidc/access-token.service';
import { accountClaimsOf } from '../oidc/account-claims';
import type { OidcRecordRepository } from '../oidc/oidc-record.repository';
import type { NativeClientService } from './native-client.service';
import type { NativeSession, NativeSessionRepository } from './native-session.repository';

/** The token request's parameters of a native session's exchanges (RFC 8693), beyond `grant_type`. */
export const NATIVE_SESSION_PARAMETERS = [
  'subject_token',
  'subject_token_type',
  'requested_token_type',
  NATIVE_SESSION.audienceParam,
] as const;

/** RFC 8693 §2.2.1: the `token_type` of an issued token that is no access token. */
const NOT_APPLICABLE_TOKEN_TYPE = 'N_A';

/** What `oidc-provider`'s clients do and its types omit: send a logout token (`sub`, `sid`). */
interface BackChannelLogoutClient {
  backchannelLogout(sub: string, sid: string): Promise<void>;
}

export interface NativeSessionServiceOptions {
  provider: Provider;
  /** The resource server every permission is a scope of (`coreApiResource`). */
  apiResource: string;
  sessions: NativeSessionRepository;
  /** Drops an app's grant and its tokens. */
  records: Pick<OidcRecordRepository, 'deleteGrant'>;
  nativeClients: Pick<NativeClientService, 'find'>;
  appService: Pick<AppService, 'find'>;
  accountService: Pick<AccountService, 'findWithPermissions' | 'findPreferences'>;
  consents: Pick<AppConsentRepository, 'findPermissions'>;
  /** The enrolled types: what an app's permission on every type (`*:read`) expands to. */
  entityTypes: Pick<EntityTypeService, 'list'>;
  logger: Logger;
}

/**
 * Native sessions (`NATIVE_SESSION`, see "Native clients" in docs/architecture/authentication.md
 * of the SDK): a native client exchanges an account's access token it holds for a session code of
 * one app its manifest lists; that app's server redeems it for tokens of its own for the account,
 * as a sign-in gives them, in a grant bound to the native client's. That grant ending (revoked,
 * expired, the client or the account gone) ends the app's, and the app hears of it (back-channel
 * logout, with the session's `sid`).
 */
export function createNativeSessionService({
  provider,
  apiResource,
  sessions,
  records,
  nativeClients,
  appService,
  accountService,
  consents,
  entityTypes,
  logger,
}: NativeSessionServiceOptions) {
  /** A string parameter of the token request. */
  const parameter = (context: TokenEndpointGrantContext, name: string) => {
    const value = context.oidc.params[name];
    return typeof value === 'string' ? value : undefined;
  };

  /**
   * What the app receives for the account: what it may ask for (its manifest, `*:read` expanded
   * against the types enrolled now), which the account allowed it and still holds.
   */
  function permissionsOf(
    account: AccountWithPermissions,
    { app, manifest }: RegisteredApp,
  ): DelegablePermission[] {
    return intersectPermissions(
      expandPermissions(manifest.permissions, entityTypes.list()),
      consents.findPermissions(account.account.id, app.id),
    ).filter((permission) => holdsPermission(account, permission));
  }

  /** Ends an app's session: its grant and tokens go, and the app is told (unless it ended it). */
  function end(session: NativeSession, { tell = true } = {}) {
    sessions.delete(session.grantId);
    records.deleteGrant(session.grantId);
    if (!tell) return;
    void (async () => {
      const client = (await provider.Client.find(session.appId)) as
        | BackChannelLogoutClient
        | undefined;
      await client?.backchannelLogout(session.accountId, session.sid);
    })().catch((error: unknown) => {
      // The app finds out at its next refresh (`invalid_grant`).
      logger.warn({ err: error, appId: session.appId }, 'An app could not be told a session ended');
    });
  }

  /** The native client asks for a session code of one app, for the account it holds a token of. */
  async function issueCode(context: TokenEndpointGrantContext) {
    const { client } = context.oidc;
    const native = nativeClients.find(client.clientId);
    if (!native) throw new errors.UnauthorizedClient('Only native clients open native sessions.');
    const appId = parameter(context, NATIVE_SESSION.audienceParam) ?? '';
    if (!native.manifest.apps?.includes(appId)) {
      throw new errors.InvalidTarget(`This client calls no app \`${appId}\`.`);
    }
    if (parameter(context, 'subject_token_type') !== NATIVE_SESSION.accessTokenType) {
      throw new errors.InvalidRequest('`subject_token_type` must be an access token.');
    }
    const requested = parameter(context, 'requested_token_type');
    if (requested !== undefined && requested !== NATIVE_SESSION.codeType) {
      throw new errors.InvalidRequest('Only a session code is issued.');
    }
    const subject = await provider.AccessToken.find(parameter(context, 'subject_token') ?? '');
    const account = subject?.accountId && accountService.findWithPermissions(subject.accountId);
    if (
      !subject?.isValid ||
      !account ||
      subject.clientId !== client.clientId ||
      !subject.grantId ||
      entityGrantOf(subject)
    ) {
      throw new errors.InvalidRequest(
        'The subject token must be an access token this client holds for an account.',
      );
    }
    const registered = appService.find(appId);
    if (!registered) throw new errors.InvalidTarget(`No app \`${appId}\` is enrolled.`);
    if (!permissionsOf(account, registered).length) {
      throw new errors.ConsentRequired(
        `The account has not allowed ${registered.app.name}: it signs in to this client again.`,
      );
    }
    const code = randomToken();
    sessions.createCode(sha256(code), {
      accountId: account.account.id,
      appId,
      clientId: client.clientId,
      nativeGrantId: subject.grantId,
      expiresAt: new Date(Date.now() + NATIVE_SESSION.codeTtlSeconds * 1000),
    });
    context.body = {
      access_token: code,
      issued_token_type: NATIVE_SESSION.codeType,
      token_type: NOT_APPLICABLE_TOKEN_TYPE,
      expires_in: NATIVE_SESSION.codeTtlSeconds,
    };
  }

  /**
   * The app redeems a session code: tokens of its own for the account, as a sign-in gives them,
   * in a grant ending no later than the native client's. Its refresh token works as any other.
   */
  async function redeem(context: TokenEndpointGrantContext) {
    const { client } = context.oidc;
    const registered = appService.find(client.clientId);
    if (!registered)
      throw new errors.UnauthorizedClient('Only enrolled apps redeem session codes.');
    if (parameter(context, NATIVE_SESSION.audienceParam) !== undefined) {
      throw new errors.InvalidRequest('A session code names its app itself: send no audience.');
    }
    const requested = parameter(context, 'requested_token_type');
    if (requested !== undefined && requested !== NATIVE_SESSION.accessTokenType) {
      throw new errors.InvalidRequest('Only an access token is issued.');
    }
    const code = sessions.consumeCode(
      sha256(parameter(context, 'subject_token') ?? ''),
      new Date(),
    );
    if (!code) throw new errors.InvalidGrant('The session code is unknown, used or expired.');
    if (code.appId !== client.clientId) {
      throw new errors.InvalidGrant('The session code is for another app.');
    }
    const nativeGrant = await provider.Grant.find(code.nativeGrantId);
    if (!nativeGrant || nativeGrant.accountId !== code.accountId) {
      throw new errors.InvalidGrant('The native client’s sign-in ended.');
    }
    const account = accountService.findWithPermissions(code.accountId);
    if (!account) throw new errors.InvalidGrant('The account is gone.');
    const permissions = permissionsOf(account, registered);
    if (!permissions.length) throw new errors.InvalidGrant('The account no longer allows the app.');
    const accountId = account.account.id;

    // A grant like a sign-in's, ending with the native client's at the latest.
    const grant = new provider.Grant({ accountId, clientId: client.clientId });
    grant.addOIDCScope(OPENID_SCOPE);
    grant.addResourceScope(apiResource, formatScope(permissions));
    grant.exp = nativeGrant.exp;
    const grantId = await grant.save();
    // No OIDC session: the tokens outlive none, and their ID tokens name the native session.
    const sid = randomUUID();
    const bound = {
      client,
      accountId,
      grantId,
      gty: NATIVE_SESSION.grantType,
      sid,
      expiresWithSession: false,
    };
    const accessToken = new provider.AccessToken({ ...bound, scope: formatScope(permissions) });
    accessToken.setAudience(apiResource);
    const refreshToken = new provider.RefreshToken({
      ...bound,
      // As a sign-in's: the refresh grant issues the ID token again (`openid`), for the core's API.
      scope: formatScope([OPENID_SCOPE, ...permissions]),
      resource: apiResource,
      rotations: 0,
    });
    // The ID token of a sign-in: the account's claims (`openid`), and the session's id.
    const idToken = Object.assign(
      new provider.IdToken(accountClaimsOf(account, accountService.findPreferences(accountId)), {
        ctx: context,
      }),
      { scope: OPENID_SCOPE },
    );
    idToken.set('sid', sid);
    sessions.create({
      grantId,
      appId: client.clientId,
      accountId,
      sid,
      clientId: code.clientId,
      nativeGrantId: code.nativeGrantId,
    });
    context.body = {
      access_token: await accessToken.save(),
      refresh_token: await refreshToken.save(),
      id_token: await idToken.issue({ use: 'idtoken' }),
      issued_token_type: NATIVE_SESSION.accessTokenType,
      token_type: 'Bearer',
      expires_in: accessToken.expiration,
      scope: formatScope(permissions),
    };
  }

  return {
    /**
     * The token endpoint's handler of `NATIVE_SESSION.grantType` requests of native sessions:
     * a session code (`subject_token_type`) redeemed by its app, or one asked for by a native
     * client (`audience`, the app's id).
     */
    exchange(context: TokenEndpointGrantContext) {
      return parameter(context, 'subject_token_type') === NATIVE_SESSION.codeType
        ? redeem(context)
        : issueCode(context);
    },

    /**
     * Whether a grant is a native session's whose native client's grant ended: its tokens are
     * refused, even when the core missed that grant's end (it is ended at once).
     */
    async hasEnded(grantId: string): Promise<boolean> {
      const session = sessions.find(grantId);
      if (!session) return false;
      const nativeGrant = await provider.Grant.find(session.nativeGrantId);
      if (nativeGrant?.accountId === session.accountId) return false;
      end(session);
      return true;
    },

    /**
     * A grant was revoked through the authorization server (a refresh token revoked or
     * replayed): a native client's ends its sessions; an app's own is no session any more.
     */
    revoked(grantId: string) {
      const own = sessions.find(grantId);
      if (own) end(own, { tell: false });
      for (const session of sessions.listByNativeGrant(grantId)) end(session);
    },

    /** Every session of the account ends (its grants are revoked: permissions changed, deleted). */
    endOfAccount(accountId: string) {
      for (const session of sessions.listByAccount(accountId)) end(session);
    },

    /** Every session bound to a native client's grants ends (revoked, enrolled again). */
    endOfClient(clientId: string) {
      for (const session of sessions.listByClient(clientId)) end(session);
    },

    /** An app's grants were revoked with its client: its sessions are no more. */
    forgetApp(appId: string) {
      sessions.deleteByApp(appId);
    },
  };
}

export type NativeSessionService = ReturnType<typeof createNativeSessionService>;
