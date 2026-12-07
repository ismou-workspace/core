import {
  APP_TOKEN,
  type AppTokenClaims,
  formatScope,
  intersectPermissions,
} from '@ismou-workspace/contracts';
import type Provider from 'oidc-provider';
import { errors, type TokenEndpointGrantContext } from 'oidc-provider';
import { type AccountService, holdsPermission } from '../accounts/account.service';
import type { AppService } from '../apps/app.service';
import type { AppConsentRepository } from '../consents/app-consent.repository';
import { entityGrantOf } from '../oidc/access-token.service';
import { accountClaimsOf } from '../oidc/account-claims';
import type { TokenSigner } from '../oidc/token-signer.service';
import type { NativeClientService } from './native-client.service';

/** The token request's parameters of an app token (RFC 8693), beyond `grant_type`. */
export const APP_TOKEN_PARAMETERS = [
  'subject_token',
  'subject_token_type',
  'requested_token_type',
  APP_TOKEN.audienceParam,
] as const;

export interface AppTokenServiceOptions {
  provider: Provider;
  nativeClients: Pick<NativeClientService, 'find'>;
  appService: Pick<AppService, 'find'>;
  accountService: Pick<AccountService, 'findWithPermissions' | 'findPreferences'>;
  consents: Pick<AppConsentRepository, 'findPermissions'>;
  signer: Pick<TokenSigner, 'sign'>;
}

/**
 * App tokens (see "Native clients" in docs/architecture/authentication.md): a native client
 * exchanges an account's access token it holds (RFC 8693) for a JWT the core signs for one app
 * its manifest lists, which that app's server accepts as `Authorization: Bearer`. It carries what
 * the account allowed that app itself, never more: the account signs in to the app in a browser
 * once first. Nothing stores it: it lasts `APP_TOKEN`'s few minutes.
 */
export function createAppTokenService({
  provider,
  nativeClients,
  appService,
  accountService,
  consents,
  signer,
}: AppTokenServiceOptions) {
  /** A string parameter of the token request. */
  const parameter = (context: TokenEndpointGrantContext, name: string) => {
    const value = context.oidc.params[name];
    return typeof value === 'string' ? value : undefined;
  };

  return {
    /**
     * The token endpoint's handler of `APP_TOKEN.grantType` requests naming an `audience`: the
     * app's id. Answers the JWT, with the permissions the account allowed the app and still holds.
     */
    async exchange(context: TokenEndpointGrantContext) {
      const { client } = context.oidc;
      const native = nativeClients.find(client.clientId);
      if (!native) throw new errors.UnauthorizedClient('Only native clients get app tokens.');
      const appId = parameter(context, APP_TOKEN.audienceParam) ?? '';
      if (!native.manifest.apps?.includes(appId)) {
        throw new errors.InvalidTarget(`This client calls no app \`${appId}\`.`);
      }
      if (parameter(context, 'subject_token_type') !== APP_TOKEN.subjectTokenType) {
        throw new errors.InvalidRequest('`subject_token_type` must be an access token.');
      }
      const requested = parameter(context, 'requested_token_type');
      if (requested !== undefined && requested !== APP_TOKEN.issuedTokenType) {
        throw new errors.InvalidRequest('Only a JWT is issued.');
      }
      const subject = await provider.AccessToken.find(parameter(context, 'subject_token') ?? '');
      const account = subject?.accountId && accountService.findWithPermissions(subject.accountId);
      if (
        !subject?.isValid ||
        !account ||
        subject.clientId !== client.clientId ||
        entityGrantOf(subject)
      ) {
        throw new errors.InvalidRequest(
          'The subject token must be an access token this client holds for an account.',
        );
      }
      const registered = appService.find(appId);
      if (!registered) throw new errors.InvalidTarget(`No app \`${appId}\` is enrolled.`);
      const accountId = account.account.id;
      // No consent to the app itself, or to nothing: the account never allowed it anything.
      const allowed = consents.findPermissions(accountId, appId);
      if (!allowed.length) {
        throw new errors.ConsentRequired(
          `The account has not allowed ${registered.app.name} yet: it signs in to it in a browser once first.`,
        );
      }
      const scope = formatScope(
        intersectPermissions(registered.manifest.permissions, allowed).filter((permission) =>
          holdsPermission(account, permission),
        ),
      );
      const claims: AppTokenClaims = {
        ...accountClaimsOf(account, accountService.findPreferences(accountId)),
        scope,
        client_id: client.clientId,
      };
      context.body = {
        access_token: await signer.sign(APP_TOKEN.type, appId, claims, APP_TOKEN.ttlSeconds * 1000),
        issued_token_type: APP_TOKEN.issuedTokenType,
        token_type: 'Bearer',
        expires_in: APP_TOKEN.ttlSeconds,
        scope,
      };
    },
  };
}

export type AppTokenService = ReturnType<typeof createAppTokenService>;
