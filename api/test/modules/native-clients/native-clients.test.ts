import { createHash, randomBytes } from 'node:crypto';
import {
  APP_TOKEN,
  AppTokenClaimsSchema,
  CORE_API_PATHS,
  CORE_INTERACTION_PATHS,
  CORE_PROTOCOL_PATHS,
  type ConsentDecisionResult,
  type ConsentRequest,
  type CurrentAccountResponse,
  coreIssuerUrl,
  ENTITY_GRANT,
  type EnrolledNativeClientList,
  fillPath,
  type NativeClientManifest,
} from '@ismou-workspace/contracts';
import { createTestBrowser, type TestBrowser } from '@ismou-workspace/test-kit';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { type ProviderApp, startProviderApp } from '../../support/entity-consumer';
import { PROTECTED_PATH, startTestApp } from '../../support/test-app';
import {
  enrollApp,
  register,
  signInToApp,
  startTestCore,
  type TestCore,
} from '../../support/test-core';

const REDIRECT_URI = 'net.ismou.test:/oauth';

const MANIFEST: NativeClientManifest = {
  kind: 'native',
  id: 'ismou-mobile',
  name: 'Ismou mobile',
  permissions: ['directory:read', 'notes.note:read'],
  redirectUris: [REDIRECT_URI],
};

let core: TestCore;
let admin: TestBrowser;
let notes: ProviderApp;

beforeEach(async () => {
  core = await startTestCore();
  admin = createTestBrowser();
  await register(core, admin, 'ada@example.com');
  notes = await startProviderApp(core, admin, 'notes', 'Notes');
});

afterEach(async () => {
  await notes.app.close();
  await core.close();
});

const oidc = (path: string) => core.api(`${CORE_PROTOCOL_PATHS.oidcIssuer}${path}`);

const enroll = (browser: TestBrowser, manifest: unknown = MANIFEST) =>
  browser.sendJson(core.api(CORE_API_PATHS.nativeClients), { manifest });

const postForm = (url: string, fields: Record<string, string>) =>
  fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(fields),
  });

interface Tokens {
  access_token: string;
  refresh_token: string;
  scope: string;
}

/**
 * Signs the browser's account in as the device does (RFC 8252): a pushed request with PKCE, the
 * browser through sign-in and consent, back to the private-use redirect URI, then the code
 * exchanged without client authentication.
 */
async function signInNatively(
  browser: TestBrowser,
  { scope = 'openid offline_access directory:read notes.note:read', inspect = false } = {},
) {
  const verifier = randomBytes(32).toString('base64url');
  const pushed = await postForm(oidc('/request'), {
    client_id: MANIFEST.id,
    response_type: 'code',
    redirect_uri: REDIRECT_URI,
    scope,
    prompt: 'consent',
    state: 'state-1',
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    code_challenge_method: 'S256',
  });
  expect(pushed.status).toBe(201);
  const { request_uri } = (await pushed.json()) as { request_uri: string };

  let url = `${oidc('/auth')}?${new URLSearchParams({ client_id: MANIFEST.id, request_uri })}`;
  let consent: ConsentRequest | undefined;
  for (let hops = 0; !url.startsWith(REDIRECT_URI); hops++) {
    if (hops > 15) throw new Error('Never sent back to the device.');
    const uid = new URL(url).pathname.match(/^\/consent\/([^/]+)$/)?.[1];
    if (uid) {
      if (inspect) {
        const asked = await browser.request(
          core.api(fillPath(CORE_INTERACTION_PATHS.consentRequest, { uid })),
        );
        consent = (await asked.json()) as ConsentRequest;
      }
      const decision = await browser.request(
        core.api(fillPath(CORE_INTERACTION_PATHS.consent, { uid })),
        { method: 'POST' },
      );
      url = ((await decision.json()) as ConsentDecisionResult).redirectTo;
      continue;
    }
    const response = await browser.request(url);
    const location = response.headers.get('location');
    if (!location) throw new Error(`Stopped at ${url} (${response.status}).`);
    url = new URL(location, url).href;
  }
  const code = new URL(url).searchParams.get('code');
  if (!code) throw new Error(`No code in ${url}.`);
  const exchanged = await postForm(oidc('/token'), {
    grant_type: 'authorization_code',
    client_id: MANIFEST.id,
    code,
    redirect_uri: REDIRECT_URI,
    code_verifier: verifier,
  });
  expect(exchanged.status).toBe(200);
  return { tokens: (await exchanged.json()) as Tokens, consent };
}

const refresh = (refreshToken: string) =>
  postForm(oidc('/token'), {
    grant_type: 'refresh_token',
    client_id: MANIFEST.id,
    refresh_token: refreshToken,
  });

const directoryWith = (accessToken: string) =>
  fetch(core.api(`${CORE_API_PATHS.directory}?search=ada`), {
    headers: { authorization: `Bearer ${accessToken}` },
  });

describe('native clients', () => {
  it('are enrolled and listed by administrators only', async () => {
    const member = createTestBrowser();
    await register(core, member, 'grace@example.com', 'Grace Hopper');
    expect((await enroll(member)).status).toBe(403);

    expect((await enroll(admin)).status).toBe(201);
    const listed = await admin.request(core.api(CORE_API_PATHS.nativeClients));
    const { clients } = (await listed.json()) as EnrolledNativeClientList;
    expect(clients).toEqual([
      expect.objectContaining({ id: MANIFEST.id, redirectUris: [REDIRECT_URI] }),
    ]);
  });

  it('refuse web redirect URIs and ids an app holds; apps refuse theirs', async () => {
    const web = { ...MANIFEST, redirectUris: ['https://evil.example/callback'] };
    expect((await enroll(admin, web)).status).toBe(400);
    expect((await enroll(admin, { ...MANIFEST, id: 'notes' })).status).toBe(409);

    await enroll(admin);
    const impostor = await startTestApp(core.url, {
      manifest: { id: MANIFEST.id, name: 'Impostor', permissions: ['account:read'], types: [] },
    });
    await expect(enrollApp(core, admin, impostor)).rejects.toThrow('409');
    await impostor.close();
  });

  it('sign an account in as public clients, and reach the core API with its token', async () => {
    await enroll(admin);
    const { tokens, consent } = await signInNatively(admin, { inspect: true });

    expect(consent?.app).toEqual({
      kind: 'native',
      id: MANIFEST.id,
      name: MANIFEST.name,
      description: null,
    });
    // The access token is for the core's API: its scope holds the permissions only.
    expect(tokens.scope.split(' ').sort()).toEqual(['directory:read', 'notes.note:read']);
    expect(tokens.refresh_token).toEqual(expect.any(String));
    expect((await directoryWith(tokens.access_token)).status).toBe(200);
    const notesList = await fetch(
      core.api(fillPath(CORE_API_PATHS.entities, { type: 'notes.note' })),
      {
        headers: { authorization: `Bearer ${tokens.access_token}` },
      },
    );
    expect(notesList.status).toBe(200);
  });

  it('get no more than their manifest allows, and no offline access without consent prompt', async () => {
    await enroll(admin);
    const { tokens } = await signInNatively(admin, {
      scope: 'openid offline_access notes.note:read notes.note:write',
    });
    expect(tokens.scope.split(' ')).not.toContain('notes.note:write');
  });

  it('rotate their refresh tokens, a replayed one ending the grant', async () => {
    await enroll(admin);
    const { tokens } = await signInNatively(admin);

    const rotated = await refresh(tokens.refresh_token);
    expect(rotated.status).toBe(200);
    const next = (await rotated.json()) as Tokens;
    expect(next.refresh_token).not.toBe(tokens.refresh_token);
    expect((await directoryWith(next.access_token)).status).toBe(200);

    expect((await refresh(tokens.refresh_token)).status).toBe(400);
    expect((await refresh(next.refresh_token)).status).toBe(400);
  });

  it('stay signed in when the browser signs out (offline access)', async () => {
    await enroll(admin);
    const { tokens } = await signInNatively(admin);

    const signOut = await admin.navigate(oidc('/session/end'));
    await admin.submitFirstForm(signOut, { logout: 'yes' });
    const session = await admin.request(core.api(CORE_API_PATHS.currentSession));
    expect(((await session.json()) as CurrentAccountResponse).current).toBeNull();

    expect((await refresh(tokens.refresh_token)).status).toBe(200);
  });

  it('lose every token, and their consents, when revoked', async () => {
    await enroll(admin);
    const { tokens } = await signInNatively(admin);

    const revoked = await admin.request(
      core.api(fillPath(CORE_API_PATHS.nativeClient, { clientId: MANIFEST.id })),
      { method: 'DELETE' },
    );
    expect(revoked.status).toBe(204);
    expect((await directoryWith(tokens.access_token)).status).toBe(401);
    // The client itself is unknown now (`invalid_client`).
    expect((await refresh(tokens.refresh_token)).status).toBe(401);

    await enroll(admin);
    const { consent } = await signInNatively(admin, { inspect: true });
    expect(consent?.newPermissions).toEqual(['directory:read', 'notes.note:read']);
  });
});

describe('app tokens', () => {
  /** The native client, calling the notes app's own API. */
  const CALLING: NativeClientManifest = { ...MANIFEST, apps: ['notes'] };

  const exchange = (subjectToken: string, fields: Record<string, string> = {}) =>
    postForm(oidc('/token'), {
      grant_type: APP_TOKEN.grantType,
      client_id: MANIFEST.id,
      subject_token: subjectToken,
      subject_token_type: APP_TOKEN.subjectTokenType,
      [APP_TOKEN.audienceParam]: 'notes',
      ...fields,
    });

  const errorOf = async (response: Response) => {
    expect(response.status).toBe(400);
    return ((await response.json()) as { error: string }).error;
  };

  it("are the core's JWTs for one app, which its server accepts", async () => {
    await enroll(admin, CALLING);
    await signInToApp(admin, notes.app);
    const { tokens } = await signInNatively(admin);

    const response = await exchange(tokens.access_token, {
      requested_token_type: APP_TOKEN.issuedTokenType,
    });
    expect(response.status).toBe(200);
    const issued = (await response.json()) as Record<string, unknown>;
    expect(issued).toEqual({
      access_token: expect.any(String),
      issued_token_type: APP_TOKEN.issuedTokenType,
      token_type: 'Bearer',
      expires_in: APP_TOKEN.ttlSeconds,
      scope: expect.any(String),
    });
    // What the account allowed the notes app, not what it allowed the native client.
    expect(String(issued.scope).split(' ')).toEqual(
      expect.arrayContaining(['account:read', 'notes.note:read', 'notes.note:write']),
    );

    const { payload, protectedHeader } = await jwtVerify(
      String(issued.access_token),
      createRemoteJWKSet(new URL(oidc('/jwks'))),
      { issuer: coreIssuerUrl(core.url), audience: 'notes', typ: APP_TOKEN.type },
    );
    expect(protectedHeader.typ).toBe(APP_TOKEN.type);
    const claims = AppTokenClaimsSchema.parse(payload);
    expect(claims).toMatchObject({
      email: 'ada@example.com',
      name: 'Ada Lovelace',
      scope: issued.scope,
      client_id: MANIFEST.id,
      ismou_app_administrator: true,
    });
    expect((payload.exp ?? 0) - (payload.iat ?? 0)).toBe(APP_TOKEN.ttlSeconds);

    const guarded = await fetch(notes.app.endpoint(PROTECTED_PATH), {
      headers: { authorization: `Bearer ${issued.access_token}` },
    });
    expect(guarded.status).toBe(200);
    expect(await guarded.json()).toEqual({ accountId: claims.sub });
    // The core takes it for none of its own.
    expect((await directoryWith(String(issued.access_token))).status).toBe(401);
  });

  it('are refused for an app the manifest does not list, or to a client listing none', async () => {
    await enroll(admin, CALLING);
    await signInToApp(admin, notes.app);
    const { tokens } = await signInNatively(admin);
    const unlisted = await exchange(tokens.access_token, { [APP_TOKEN.audienceParam]: 'calendar' });
    expect(await errorOf(unlisted)).toBe('invalid_target');

    await enroll(admin, MANIFEST);
    const { tokens: plain } = await signInNatively(admin);
    expect(await errorOf(await exchange(plain.access_token))).toBe('unauthorized_client');
  });

  it('need the account to have allowed the app itself', async () => {
    await enroll(admin, CALLING);
    const { tokens } = await signInNatively(admin);
    const refused = await exchange(tokens.access_token);
    expect(await errorOf(refused)).toBe('consent_required');
  });

  it('are refused for a subject token of another client, or a wrong token type', async () => {
    await enroll(admin, CALLING);
    await signInToApp(admin, notes.app);
    const { tokens } = await signInNatively(admin);
    const [appsToken = ''] = notes.app.accessTokens();
    expect(await errorOf(await exchange(appsToken))).toBe('invalid_request');
    expect(await errorOf(await exchange(tokens.access_token, { requested_token_type: 'x' }))).toBe(
      'invalid_request',
    );
  });

  it('leave native clients without entity grants', async () => {
    await enroll(admin, CALLING);
    await signInToApp(admin, notes.app);
    const { tokens } = await signInNatively(admin);
    const response = await postForm(oidc('/token'), {
      grant_type: ENTITY_GRANT.grantType,
      client_id: MANIFEST.id,
      subject_token: tokens.access_token,
      subject_token_type: ENTITY_GRANT.tokenType,
      scope: 'notes.note:read',
      [ENTITY_GRANT.entityParam]: JSON.stringify({
        type: 'notes.note',
        providerId: 'notes',
        ownerId: 'someone',
        id: 'n1',
        via: null,
      }),
    });
    expect(await errorOf(response)).toBe('unauthorized_client');
  });
});
