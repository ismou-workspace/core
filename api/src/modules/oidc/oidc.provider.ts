import {
  ACCOUNT_CLAIM_NAMES,
  APP_KEY_ALGORITHM,
  APP_PROTOCOL_PATHS,
  appEndpoint,
  appRedirectUri,
  ENTITY_GRANT,
  expandPermissions,
  fillPath,
  formatScope,
  isAnyTypePermission,
  NATIVE_SESSION,
  OFFLINE_ACCESS_SCOPE,
  OPENID_SCOPE,
} from '@ismou-workspace/contracts';
import {
  CORE_INTERACTION_PATHS,
  CORE_PAGE_PATHS,
  isBrowserExtensionOriginOf,
  type NativeClientManifest,
} from '@ismou-workspace/core-contracts';
import { randomToken } from '@ismou-workspace/server-kit';
import { html, raw } from 'hono/html';
import type { HtmlEscapedString } from 'hono/utils/html';
import Provider, { type AdapterPayload, errors, type KoaContextWithOIDC } from 'oidc-provider';
import type { AccountService } from '../accounts/account.service';
import type { RegisteredApp } from '../apps/app.repository';
import type { AppService } from '../apps/app.service';
import type { EntityTypeService } from '../entity-types/entity-type.service';
import type { NativeClientService } from '../native-clients/native-client.service';
import type { BrowserSessionService } from '../sessions/browser-session.service';
import type { CoreCookies } from '../sessions/core.cookies';
import { accountClaimsOf } from './account-claims';
import { createOidcAdapterFactory } from './oidc.adapter';
import type { OidcRecordRepository } from './oidc-record.repository';
import type { OidcSecretRepository } from './oidc-secret.repository';
import type { TokenSigner } from './token-signer.service';

const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * MINUTE_MS;
const ACCESS_TOKEN_TTL_MS = 10 * MINUTE_MS;
const CLIENT_CREDENTIALS_TTL_MS = 10 * MINUTE_MS;
const AUTHORIZATION_CODE_TTL_MS = MINUTE_MS;
const PUSHED_AUTHORIZATION_REQUEST_TTL_MS = MINUTE_MS;
const ID_TOKEN_TTL_MS = 10 * MINUTE_MS;
const INTERACTION_TTL_MS = 10 * MINUTE_MS;
const REFRESH_TOKEN_TTL_MS = 30 * DAY_MS;
const OIDC_SESSION_TTL_MS = 7 * DAY_MS;
const GRANT_TTL_MS = 30 * DAY_MS;
const DEVICE_NAME_LENGTH = 60;
/**
 * A device stays signed in for a year at most: its refresh token slides with each rotation, the
 * grant it rests on does not.
 */
const NATIVE_GRANT_TTL_MS = 365 * DAY_MS;

export interface OidcProviderOptions {
  issuer: string;
  /** The core's origin: where browsers sign in again after signing out. */
  coreUrl: string;
  records: OidcRecordRepository;
  secrets: OidcSecretRepository;
  signer: Pick<TokenSigner, 'jwks'>;
  accountService: AccountService;
  appService: Pick<AppService, 'find'>;
  nativeClients: Pick<NativeClientService, 'find'>;
  /** The enrolled types: what a permission on every type (`*:read`) expands to. */
  entityTypes: Pick<EntityTypeService, 'list'>;
  browserSessions: BrowserSessionService;
  cookies: CoreCookies;
  /** Outbound HTTP to apps (back-channel logout). */
  fetch: typeof globalThis.fetch;
  /**
   * Whether a grant is a native session's whose native client's grant ended: its tokens no
   * longer refresh (see `createNativeSessionService`).
   */
  nativeSessionEnded: (grantId: string) => Promise<boolean>;
}

/** An enrolled app, described as OAuth client metadata: the manifest in force decides it all. */
export function clientMetadataOf({ app, manifest }: RegisteredApp): AdapterPayload {
  return {
    client_id: app.id,
    client_name: app.name,
    redirect_uris: [appRedirectUri(app.url)],
    post_logout_redirect_uris: [app.url],
    grant_types: [
      'authorization_code',
      'refresh_token',
      'client_credentials',
      // Entity grants (RFC 8693): see `createEntityGrantService`, registered by the composition root.
      ENTITY_GRANT.grantType,
    ],
    response_types: ['code'],
    token_endpoint_auth_method: 'private_key_jwt',
    token_endpoint_auth_signing_alg: APP_KEY_ALGORITHM,
    jwks: manifest.jwks,
    require_pushed_authorization_requests: true,
    backchannel_logout_uri: appEndpoint(app.url, APP_PROTOCOL_PATHS.backChannelLogout),
    backchannel_logout_session_required: true,
    // Permissions are scopes of the core's API (a resource server): see `coreApiResource`.
    scope: OPENID_SCOPE,
  };
}

/**
 * A native client (an app installed on a device), described as OAuth client metadata: a public
 * client (RFC 8252) sent back to private-use URIs, keeping a refresh token past the browser
 * session (`offline_access`). No client credentials, no entity grant, no back-channel logout:
 * removing the account from the device revokes its tokens (RFC 7009). Token exchange only when
 * its manifest lists apps, for session codes of those apps (see `createNativeSessionService`).
 */
export function nativeClientMetadataOf(manifest: NativeClientManifest): AdapterPayload {
  return {
    client_id: manifest.id,
    client_name: manifest.name,
    application_type: 'native',
    redirect_uris: manifest.redirectUris,
    grant_types: [
      'authorization_code',
      'refresh_token',
      ...(manifest.apps?.length ? [NATIVE_SESSION.grantType] : []),
    ],
    response_types: ['code'],
    token_endpoint_auth_method: 'none',
    require_pushed_authorization_requests: true,
    scope: formatScope([OPENID_SCOPE, OFFLINE_ACCESS_SCOPE]),
  };
}

/**
 * The core's API as an OAuth resource server (RFC 8707). Permissions are its scopes rather than
 * static OpenID scopes: type permissions come and go with the apps' manifests, and the resource
 * server's scopes are read from the registry at each request. Apps never send `resource`: it is
 * the default, and every access token is for it.
 */
export function coreApiResource(coreUrl: string): string {
  return new URL('/api', coreUrl).href;
}

/** Plain pages for the few screens `oidc-provider` renders itself. `html` escapes values. */
function page(title: string, body: HtmlEscapedString) {
  return html`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title>
<meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="font-family:system-ui,sans-serif;max-width:32rem;margin:4rem auto;padding:0 1rem">${body}</body></html>`.toString();
}

/** `__Host-` for the session; the two others live on one path, which only `__Secure-` allows. */
const oidcCookieNames = (secure: boolean) => ({
  session: `${secure ? '__Host-' : ''}ismou_core_oidc_session`,
  interaction: `${secure ? '__Secure-' : ''}ismou_core_oidc_interaction`,
  resume: `${secure ? '__Secure-' : ''}ismou_core_oidc_resume`,
});

/**
 * The authorization server of the platform (OAuth 2.1 + OpenID Connect), library-provided:
 * `private_key_jwt` clients, pushed authorization requests, authorization code + PKCE, refresh
 * token rotation, client credentials, discovery, JWKS, revocation, RP-initiated and back-channel
 * logout. The core resolves interactions itself (sign-in, consent: see `oidc.routes.ts`).
 */
export function createOidcProvider({
  issuer,
  coreUrl,
  records,
  secrets,
  signer,
  accountService,
  appService,
  nativeClients,
  entityTypes,
  browserSessions,
  cookies,
  fetch,
  nativeSessionEnded,
}: OidcProviderOptions) {
  const apiResource = coreApiResource(coreUrl);
  /**
   * What a client may ever be granted: its manifest's permissions (in force), a permission on
   * every type expanded against the types enrolled now.
   */
  const permissionsOf = (clientId: string) =>
    expandPermissions(
      appService.find(clientId)?.manifest.permissions ??
        nativeClients.find(clientId)?.manifest.permissions ??
        [],
      entityTypes.list(),
    );
  const provider = new Provider(issuer, {
    adapter: createOidcAdapterFactory({
      records,
      findClient: (clientId) => {
        const registered = appService.find(clientId);
        if (registered) return clientMetadataOf(registered);
        const native = nativeClients.find(clientId);
        return native && nativeClientMetadataOf(native.manifest);
      },
    }),
    jwks: signer.jwks,
    cookies: {
      keys: secrets.findOrCreate('cookie-keys', () => [randomToken(), randomToken()]),
      // The core's own, as its session cookie: over https, no subdomain can plant one.
      names: oidcCookieNames(coreUrl.startsWith('https:')),
    },
    async findAccount(_context, accountId, token) {
      // A native session's grant ends with its native client's: its refresh token stops there.
      if (token?.grantId && (await nativeSessionEnded(token.grantId))) return undefined;
      const found = accountService.findWithPermissions(accountId);
      if (!found) return undefined;
      return {
        accountId,
        claims: () => accountClaimsOf(found, accountService.findPreferences(accountId)),
      };
    },
    // `offline_access` is granted to native clients only (their client `scope`).
    scopes: [OPENID_SCOPE, OFFLINE_ACCESS_SCOPE],
    claims: { [OPENID_SCOPE]: ['sub', ...ACCOUNT_CLAIM_NAMES] },
    conformIdTokenClaims: false,
    extraParams: {
      // What a native client calls the device it runs on, shown in the list of devices.
      device(_context: KoaContextWithOIDC, value: string | undefined) {
        if (value && value.length > DEVICE_NAME_LENGTH) {
          throw new errors.InvalidRequest(
            `\`device\` is ${DEVICE_NAME_LENGTH} characters at most.`,
          );
        }
      },
      /*
       * A permission on every type requested (`*:read`) becomes that permission of each type
       * enrolled now, before a pushed request is stored: the consent and the token hold concrete
       * permissions only (see docs/architecture/identity-and-permissions.md). Other scopes stay.
       */
      scope(context: KoaContextWithOIDC, value: string | undefined) {
        const requested = value?.split(' ') ?? [];
        const { params } = context.oidc;
        if (!params || !requested.some(isAnyTypePermission)) return;
        const types = entityTypes.list();
        params.scope = formatScope(
          requested.flatMap((scope) =>
            isAnyTypePermission(scope) ? expandPermissions([scope], types) : [scope],
          ),
        );
      },
    },
    responseTypes: ['code'],
    // Apps authenticate with their key; native clients are public (PKCE binds their codes).
    clientAuthMethods: ['private_key_jwt', 'none'],
    /*
     * Who may call the endpoints from a browser: the library's rule (a public client, or any at
     * `userinfo`, from the origin of one of its redirect URIs), and a browser extension from its
     * own origin, which its claimed HTTPS redirect URI never is.
     */
    clientBasedCORS(context, origin, client) {
      if (origin === 'null') return false;
      if (context.oidc.route !== 'userinfo' && client.clientAuthMethod !== 'none') return false;
      return (client.redirectUris ?? []).some(
        (uri) => URL.parse(uri)?.origin === origin || isBrowserExtensionOriginOf(uri, origin),
      );
    },
    enabledJWA: { clientAuthSigningAlgValues: [APP_KEY_ALGORITHM] },
    pkce: { required: () => true },
    issueRefreshToken: async (_context, client) => client.grantTypeAllowed('refresh_token'),
    // What an entity grant stores beside its access token (its entity) stays as it was set.
    extraTokenClaims: (_context, token) => token.extra,
    rotateRefreshToken: true,
    interactions: {
      url: (_context, interaction) =>
        fillPath(CORE_INTERACTION_PATHS.interaction, { uid: interaction.uid }),
    },
    // Apps are vetted by an administrator, and may run on a loopback address in development:
    // the library's protection against requests to special-use addresses would refuse those.
    fetch: (url, init) => {
      const { dispatcher: _dispatcher, ...request } = (init ?? {}) as RequestInit & {
        dispatcher?: unknown;
      };
      return fetch(url, request);
    },
    features: {
      devInteractions: { enabled: false },
      resourceIndicators: {
        enabled: true,
        defaultResource: () => apiResource,
        // The ID token's `openid` aside, every token is for the core's API.
        useGrantedResource: () => true,
        getResourceServerInfo(_context, indicator, client) {
          if (indicator !== apiResource) throw new errors.InvalidTarget();
          return {
            scope: formatScope(permissionsOf(client.clientId)),
            accessTokenFormat: 'opaque',
            accessTokenTTL: ACCESS_TOKEN_TTL_MS / 1000,
          };
        },
      },
      clientCredentials: { enabled: true },
      pushedAuthorizationRequests: { enabled: true, requirePushedAuthorizationRequests: true },
      revocation: { enabled: true },
      backchannelLogout: { enabled: true },
      rpInitiatedLogout: {
        enabled: true,
        // Signing out anywhere signs out of the core too, without a prompt, and of every app the
        // browser signed in to (back-channel logout).
        logoutSource(context: KoaContextWithOIDC, form: string) {
          const token = context.cookies.get(cookies.session.name);
          if (token) browserSessions.revoke(token);
          context.body = page(
            'Signing out',
            raw(`${form}<script>const form = document.forms[0];
const confirm = document.createElement('input');
Object.assign(confirm, { type: 'hidden', name: 'logout', value: 'yes' });
form.append(confirm); form.submit();</script>`),
          );
        },
        // Signing out from the core itself (no app to go back to): its sign-in page.
        postLogoutSuccessSource(context: KoaContextWithOIDC) {
          context.redirect(new URL(CORE_PAGE_PATHS.signIn, coreUrl).href);
        },
      },
    },
    renderError(context, out) {
      context.type = 'html';
      const message = out.error_description ?? out.error;
      context.body = page(
        'Sign-in error',
        html`<h1>Something went wrong</h1><p>${message}</p>` as HtmlEscapedString,
      );
    },
    // oidc-provider expects lifetimes in seconds.
    ttl: {
      AccessToken: ACCESS_TOKEN_TTL_MS / 1000,
      AuthorizationCode: AUTHORIZATION_CODE_TTL_MS / 1000,
      ClientCredentials: CLIENT_CREDENTIALS_TTL_MS / 1000,
      IdToken: ID_TOKEN_TTL_MS / 1000,
      Interaction: INTERACTION_TTL_MS / 1000,
      PushedAuthorizationRequest: PUSHED_AUTHORIZATION_REQUEST_TTL_MS / 1000,
      RefreshToken: REFRESH_TOKEN_TTL_MS / 1000,
      Session: OIDC_SESSION_TTL_MS / 1000,
      Grant: (_context, grant) =>
        (grant.clientId && nativeClients.find(grant.clientId)
          ? NATIVE_GRANT_TTL_MS
          : GRANT_TTL_MS) / 1000,
    },
  });
  // Its addresses (discovery, redirects) follow the request's protocol and host, which
  // `oidc-routes` sets to the core's public ones: whoever asks (a browser behind a TLS proxy, an
  // installed app on the loopback interface), they are the issuer's.
  provider.proxy = true;
  return provider;
}
