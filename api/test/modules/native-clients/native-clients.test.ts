import { createHash, randomBytes } from 'node:crypto';
import {
  APP_PROTOCOL_PATHS,
  CORE_API_PATHS,
  CORE_PROTOCOL_PATHS,
  coreIssuerUrl,
  ENTITY_GRANT,
  fillPath,
  NATIVE_SESSION,
} from '@ismou-workspace/contracts';
import {
  CORE_INTERACTION_PATHS,
  CORE_WEB_API_PATHS,
  type ConsentDecisionResult,
  type ConsentRequest,
  type CurrentAccountResponse,
  type EnrolledNativeClientList,
  type NativeClientManifest,
} from '@ismou-workspace/core-contracts';
import { createTestBrowser, type TestBrowser } from '@ismou-workspace/test-kit';
import { and, eq } from 'drizzle-orm';
import { createRemoteJWKSet, decodeJwt, jwtVerify } from 'jose';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { appConsents } from '../../../src/modules/consents/app-consent.entity';
import {
  nativeSessionCodes,
  nativeSessions,
} from '../../../src/modules/native-clients/native-session.entity';
import { oidcRecords } from '../../../src/modules/oidc/oidc-record.entity';
import { type ProviderApp, startProviderApp } from '../../support/entity-consumer';
import { startTestApp } from '../../support/test-app';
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
/** The logout tokens the core sent to apps (back-channel logout), oldest first. */
let logoutTokens: string[];

beforeEach(async () => {
  logoutTokens = [];
  core = await startTestCore({
    fetch: async (input, init) => {
      const request = new Request(input, init);
      if (new URL(request.url).pathname.endsWith(APP_PROTOCOL_PATHS.backChannelLogout)) {
        const token = new URLSearchParams(await request.clone().text()).get('logout_token');
        if (token) logoutTokens.push(token);
      }
      return fetch(request);
    },
  });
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
  browser.sendJson(core.api(CORE_WEB_API_PATHS.nativeClients), { manifest });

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
    const listed = await admin.request(core.api(CORE_WEB_API_PATHS.nativeClients));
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

  it("are called from a browser extension's own origin, no other", async () => {
    const extension = {
      ...MANIFEST,
      id: 'ismou-extension',
      redirectUris: [
        'https://bkkhmjadciohmapinhnpochajdginfim.chromiumapp.org/oauth',
        'https://37a100d55660164522fedf379bac51a1c1d2b642.extensions.allizom.org/oauth',
      ],
    };
    expect((await enroll(admin, extension)).status).toBe(201);
    const push = (clientId: string, origin: string) =>
      fetch(oidc('/request'), {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded', origin },
        body: new URLSearchParams({
          client_id: clientId,
          response_type: 'code',
          redirect_uri:
            clientId === extension.id ? (extension.redirectUris[0] as string) : REDIRECT_URI,
          scope: 'openid directory:read',
          code_challenge: createHash('sha256').update('verifier').digest('base64url'),
          code_challenge_method: 'S256',
        }),
      });

    const chromium = await push(
      extension.id,
      'chrome-extension://bkkhmjadciohmapinhnpochajdginfim',
    );
    expect(chromium.status).toBe(201);
    expect(chromium.headers.get('access-control-allow-origin')).toBe(
      'chrome-extension://bkkhmjadciohmapinhnpochajdginfim',
    );
    const firefox = 'moz-extension://8a061e67-e8fe-4c45-ba55-f31ab00c9766';
    expect((await push(extension.id, firefox)).status).toBe(201);

    expect(
      (await push(extension.id, 'chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa')).status,
    ).toBe(400);
    expect((await push(extension.id, 'https://evil.example')).status).toBe(400);
    await enroll(admin);
    expect((await push(MANIFEST.id, firefox)).status).toBe(400);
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
    const session = await admin.request(core.api(CORE_WEB_API_PATHS.currentSession));
    expect(((await session.json()) as CurrentAccountResponse).current).toBeNull();

    expect((await refresh(tokens.refresh_token)).status).toBe(200);
  });

  it('lose every token, and their consents, when revoked', async () => {
    await enroll(admin);
    const { tokens } = await signInNatively(admin);

    const revoked = await admin.request(
      core.api(fillPath(CORE_WEB_API_PATHS.nativeClient, { clientId: MANIFEST.id })),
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

/** Polls until `check` holds (what the core does in the background). */
async function eventually(check: () => boolean) {
  for (let attempt = 0; attempt < 50; attempt++) {
    if (check()) return;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error('Never happened.');
}

describe('native sessions', () => {
  /** The native client, calling the notes app's own API. */
  const CALLING: NativeClientManifest = { ...MANIFEST, apps: ['notes'] };

  /** The native client asks for a session code of the app (`audience`). */
  const askCode = (subjectToken: string, fields: Record<string, string> = {}) =>
    postForm(oidc('/token'), {
      grant_type: NATIVE_SESSION.grantType,
      client_id: MANIFEST.id,
      subject_token: subjectToken,
      subject_token_type: NATIVE_SESSION.accessTokenType,
      [NATIVE_SESSION.audienceParam]: 'notes',
      ...fields,
    });

  /** The app's server redeems a session code, as itself. */
  const redeem = (code: string, app = notes.app) =>
    app.tokenRequest({
      grant_type: NATIVE_SESSION.grantType,
      subject_token: code,
      subject_token_type: NATIVE_SESSION.codeType,
    });

  const errorOf = async (response: Response) => {
    expect(response.status).toBe(400);
    return ((await response.json()) as { error: string }).error;
  };

  /** A session code of the notes app, for the account the device signed in. */
  async function codeOf(accessToken: string): Promise<string> {
    const response = await askCode(accessToken);
    expect(response.status).toBe(200);
    return ((await response.json()) as { access_token: string }).access_token;
  }

  interface SessionTokens {
    access_token: string;
    refresh_token: string;
    id_token: string;
    scope: string;
  }

  /** Signs the device in, then opens a session of the notes app for it. */
  async function openSession() {
    const { tokens } = await signInNatively(admin);
    const redeemed = await redeem(await codeOf(tokens.access_token));
    expect(redeemed.status).toBe(200);
    return { device: tokens, app: (await redeemed.json()) as SessionTokens };
  }

  const notesWith = (accessToken: string) =>
    fetch(core.api(fillPath(CORE_API_PATHS.entities, { type: 'notes.note' })), {
      headers: { authorization: `Bearer ${accessToken}` },
    });

  const refreshAsApp = (refreshToken: string) =>
    notes.app.tokenRequest({ grant_type: 'refresh_token', refresh_token: refreshToken });

  const verifyIdToken = async (idToken: string) =>
    (
      await jwtVerify(idToken, createRemoteJWKSet(new URL(oidc('/jwks'))), {
        issuer: coreIssuerUrl(core.url),
        audience: 'notes',
      })
    ).payload;

  /** The device removes the account: it revokes its refresh token (RFC 7009). */
  const revokeDevice = (refreshToken: string) =>
    postForm(oidc('/token/revocation'), {
      client_id: MANIFEST.id,
      token: refreshToken,
      token_type_hint: 'refresh_token',
    });

  describe('consent', () => {
    it('shows the apps the client calls and records their consents with its own', async () => {
      await enroll(admin, CALLING);
      const { consent } = await signInNatively(admin, { inspect: true });

      expect(consent?.apps).toEqual([
        {
          id: 'notes',
          name: 'Notes',
          description: null,
          iconUrl: expect.any(String),
          permissions: expect.arrayContaining(['account:read', 'notes.note:write']),
          newPermissions: expect.arrayContaining(['account:read', 'notes.note:write']),
        },
      ]);
      // Every type permission shown has its type's labels.
      expect(consent?.types.map((type) => type.id)).toEqual(
        expect.arrayContaining(['notes.note', 'notes.folder']),
      );
      // The app itself asks no consent any more.
      expect((await signInToApp(admin, notes.app)).consentAsked).toBe(false);
    });

    it('opens again when only an app it calls has permissions never allowed', async () => {
      await enroll(admin, CALLING);
      await signInNatively(admin);
      expect((await signInNatively(admin, { inspect: true })).consent).toBeUndefined();

      core.database.delete(appConsents).where(eq(appConsents.appId, 'notes')).run();
      const { consent } = await signInNatively(admin, { inspect: true });
      expect(consent?.newPermissions).toEqual([]);
      expect(consent?.apps[0]?.newPermissions).toEqual(consent?.apps[0]?.permissions);
    });

    it('lists no app for an app asking', async () => {
      const started = await admin.navigate(notes.app.endpoint(APP_PROTOCOL_PATHS.signIn));
      const uid = new URL(started.url).pathname.match(/^\/consent\/([^/]+)$/)?.[1] ?? '';
      const asked = await admin.request(
        core.api(fillPath(CORE_INTERACTION_PATHS.consentRequest, { uid })),
      );
      expect(((await asked.json()) as ConsentRequest).apps).toEqual([]);
    });
  });

  describe('session codes', () => {
    it('are opaque codes of one app, for a minute', async () => {
      await enroll(admin, CALLING);
      const { tokens } = await signInNatively(admin);
      const response = await askCode(tokens.access_token, {
        requested_token_type: NATIVE_SESSION.codeType,
      });
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({
        access_token: expect.any(String),
        issued_token_type: NATIVE_SESSION.codeType,
        token_type: 'N_A',
        expires_in: NATIVE_SESSION.codeTtlSeconds,
      });
    });

    it('are refused for an app the manifest does not list, or to a client listing none', async () => {
      await enroll(admin, CALLING);
      const { tokens } = await signInNatively(admin);
      const unlisted = await askCode(tokens.access_token, {
        [NATIVE_SESSION.audienceParam]: 'calendar',
      });
      expect(await errorOf(unlisted)).toBe('invalid_target');

      await enroll(admin, MANIFEST);
      const { tokens: plain } = await signInNatively(admin);
      expect(await errorOf(await askCode(plain.access_token))).toBe('unauthorized_client');
    });

    it('are refused to an app', async () => {
      await signInToApp(admin, notes.app);
      const response = await notes.app.tokenRequest({
        grant_type: NATIVE_SESSION.grantType,
        subject_token: notes.app.accessTokens()[0] ?? '',
        subject_token_type: NATIVE_SESSION.accessTokenType,
        [NATIVE_SESSION.audienceParam]: 'notes',
      });
      expect(await errorOf(response)).toBe('unauthorized_client');
    });

    it('are refused for a subject token of another client, or a wrong token type', async () => {
      await enroll(admin, CALLING);
      await signInToApp(admin, notes.app);
      const { tokens } = await signInNatively(admin);
      const [appsToken = ''] = notes.app.accessTokens();
      expect(await errorOf(await askCode(appsToken))).toBe('invalid_request');
      const wrongType = await askCode(tokens.access_token, { requested_token_type: 'x' });
      expect(await errorOf(wrongType)).toBe('invalid_request');
    });

    it('need the account to have allowed the app', async () => {
      await enroll(admin, CALLING);
      const { tokens } = await signInNatively(admin);
      core.database.delete(appConsents).where(eq(appConsents.appId, 'notes')).run();
      expect(await errorOf(await askCode(tokens.access_token))).toBe('consent_required');
    });
  });

  describe('redeemed', () => {
    it("give the app a sign-in's tokens for the account, which refresh", async () => {
      await enroll(admin, CALLING);
      const { app } = await openSession();

      expect(app.scope.split(' ')).toEqual(
        expect.arrayContaining(['account:read', 'notes.note:read', 'notes.note:write']),
      );
      expect((await notesWith(app.access_token)).status).toBe(200);
      const claims = await verifyIdToken(app.id_token);
      expect(claims).toMatchObject({
        email: 'ada@example.com',
        name: 'Ada Lovelace',
        sid: expect.any(String),
      });

      const refreshed = await refreshAsApp(app.refresh_token);
      expect(refreshed.status).toBe(200);
      const next = (await refreshed.json()) as SessionTokens;
      expect(next.refresh_token).not.toBe(app.refresh_token);
      expect((await notesWith(next.access_token)).status).toBe(200);
      expect(await verifyIdToken(next.id_token)).toMatchObject({
        sub: claims.sub,
        email: 'ada@example.com',
        sid: claims.sid,
      });
    });

    it('once, by their app only, before they expire', async () => {
      await enroll(admin, CALLING);
      const { tokens } = await signInNatively(admin);

      const used = await codeOf(tokens.access_token);
      expect((await redeem(used)).status).toBe(200);
      expect(await errorOf(await redeem(used))).toBe('invalid_grant');

      const jotter = await startProviderApp(core, admin, 'jotter', 'Jotter');
      try {
        const another = await redeem(await codeOf(tokens.access_token), jotter.app);
        expect(await errorOf(another)).toBe('invalid_grant');
      } finally {
        await jotter.app.close();
      }

      const expired = await codeOf(tokens.access_token);
      core.database
        .update(nativeSessionCodes)
        .set({ expiresAt: new Date(0) })
        .run();
      expect(await errorOf(await redeem(expired))).toBe('invalid_grant');

      // The native client itself redeems none.
      const byClient = await postForm(oidc('/token'), {
        grant_type: NATIVE_SESSION.grantType,
        client_id: MANIFEST.id,
        subject_token: await codeOf(tokens.access_token),
        subject_token_type: NATIVE_SESSION.codeType,
      });
      expect(await errorOf(byClient)).toBe('unauthorized_client');
    });

    it("are refused once the device's grant is gone", async () => {
      await enroll(admin, CALLING);
      const { tokens } = await signInNatively(admin);
      const code = await codeOf(tokens.access_token);
      expect((await revokeDevice(tokens.refresh_token)).status).toBe(200);
      expect(await errorOf(await redeem(code))).toBe('invalid_grant');
    });
  });

  describe('end with the native grant', () => {
    it('when the device revokes its refresh token: the app is told (back-channel logout)', async () => {
      await enroll(admin, CALLING);
      const { device, app } = await openSession();
      const { sid } = await verifyIdToken(app.id_token);

      expect((await revokeDevice(device.refresh_token)).status).toBe(200);
      expect((await notesWith(app.access_token)).status).toBe(401);
      expect(await errorOf(await refreshAsApp(app.refresh_token))).toBe('invalid_grant');
      await eventually(() => logoutTokens.length === 1);
      expect(decodeJwt(logoutTokens[0] ?? '')).toMatchObject({ aud: 'notes', sid });
    });

    it('when the native client is revoked', async () => {
      await enroll(admin, CALLING);
      const { app } = await openSession();
      const revoked = await admin.request(
        core.api(fillPath(CORE_WEB_API_PATHS.nativeClient, { clientId: MANIFEST.id })),
        { method: 'DELETE' },
      );
      expect(revoked.status).toBe(204);
      expect(await errorOf(await refreshAsApp(app.refresh_token))).toBe('invalid_grant');
      await eventually(() => logoutTokens.length === 1);
    });

    it('even when the core missed its end: the app refreshes no more', async () => {
      await enroll(admin, CALLING);
      const { app } = await openSession();
      const [session] = core.database.select().from(nativeSessions).all();
      core.database
        .delete(oidcRecords)
        .where(
          and(eq(oidcRecords.model, 'Grant'), eq(oidcRecords.id, session?.nativeGrantId ?? '')),
        )
        .run();

      expect(await errorOf(await refreshAsApp(app.refresh_token))).toBe('invalid_grant');
      expect((await notesWith(app.access_token)).status).toBe(401);
      await eventually(() => logoutTokens.length === 1);
    });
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
