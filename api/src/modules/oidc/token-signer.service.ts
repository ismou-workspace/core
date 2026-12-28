import { generateKeyPairSync, randomUUID } from 'node:crypto';
import { importJWK, type JWK as JoseJwk, type JWTPayload, SignJWT } from 'jose';
import type { JWK } from 'oidc-provider';
import type { OidcSecretRepository } from './oidc-secret.repository';

const SIGNING_ALGORITHM = 'RS256';

export interface TokenSignerOptions {
  /** The core's OAuth issuer: every token it signs names it. */
  issuer: string;
  secrets: OidcSecretRepository;
}

function generateSigningKeys(): { keys: JWK[] } {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const jwk = privateKey.export({ format: 'jwk' }) as JWK;
  return { keys: [{ ...jwk, kid: randomUUID(), alg: SIGNING_ALGORITHM, use: 'sig' }] };
}

/**
 * The core's signing key, shared by the authorization server (ID tokens, logout tokens) and
 * the tokens the core mints itself (security events, provider access tokens): apps verify them
 * all against the one JWKS the issuer publishes.
 */
export function createTokenSigner({ issuer, secrets }: TokenSignerOptions) {
  const jwks = secrets.findOrCreate('jwks', generateSigningKeys);
  const [signingJwk] = jwks.keys;
  if (!signingJwk) throw new Error('The core has no signing key.');
  // The same JSON Web Key, typed by each library its own way.
  const signingKey = importJWK(signingJwk as JoseJwk, SIGNING_ALGORITHM);

  return {
    /** The private JWKS, for `oidc-provider`. */
    jwks,

    /** Signs `claims` as the issuer, for `audience`, valid for `ttlMs`. */
    async sign(type: string, audience: string, claims: JWTPayload, ttlMs: number): Promise<string> {
      return new SignJWT(claims)
        .setProtectedHeader({ alg: SIGNING_ALGORITHM, kid: signingJwk.kid, typ: type })
        .setIssuer(issuer)
        .setAudience(audience)
        .setIssuedAt()
        .setExpirationTime(new Date(Date.now() + ttlMs))
        .setJti(randomUUID())
        .sign(await signingKey);
    },
  };
}

export type TokenSigner = ReturnType<typeof createTokenSigner>;
