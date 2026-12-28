import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { ARTEMIS_API_PATHS } from '@ismou-workspace/artemis-contracts';
import {
  CORE_API_PATHS,
  CORE_PROTOCOL_PATHS,
  type EntityList,
  fillPath,
} from '@ismou-workspace/contracts';
import {
  CORE_INTERACTION_PATHS,
  CORE_WEB_API_PATHS,
  type ConsentDecisionResult,
  type NativeClientManifest,
} from '@ismou-workspace/core-contracts';
import { createTestBrowser, type TestBrowser } from '@ismou-workspace/test-kit';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { enrollNativeClient } from '../../support/core-settings';
import { startProviderApp } from '../../support/entity-consumer';
import type { MemoryProviders, StoredEntity } from '../../support/memory-providers';
import { SAMPLE_MANIFEST, startTestApp, type TestApp } from '../../support/test-app';
import {
  enrollApp,
  register,
  signInToApp,
  startTestCore,
  TEST_PASSWORD,
  type TestCore,
} from '../../support/test-core';

const REDIRECT_URI = 'net.ismou.test:/oauth';

const MANIFEST: NativeClientManifest = {
  kind: 'native',
  id: 'ismou-test',
  name: 'Ismou test',
  permissions: ['account:read', 'artemis:use'],
  redirectUris: [REDIRECT_URI],
};

let core: TestCore;
let admin: TestBrowser;
let adaId: string;
let apps: TestApp[];

beforeEach(async () => {
  core = await startTestCore();
  admin = createTestBrowser();
  adaId = (await register(core, admin, 'ada@example.com')).account.id;
  apps = [];
});

afterEach(async () => {
  for (const app of apps) await app.close();
  await core.close();
});

const oidc = (path: string) => core.api(`${CORE_PROTOCOL_PATHS.oidcIssuer}${path}`);

const postForm = (url: string, fields: Record<string, string>) =>
  fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(fields),
  });

/**
 * Signs the browser's account in as the device does (RFC 8252): a pushed request with PKCE, the
 * browser through sign-in and consent, back to the private-use redirect URI, then the code
 * exchanged without client authentication.
 */
async function signInNatively(browser: TestBrowser, scope: string) {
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
  for (let hops = 0; !url.startsWith(REDIRECT_URI); hops++) {
    if (hops > 15) throw new Error('Never sent back to the device.');
    const uid = new URL(url).pathname.match(/^\/consent\/([^/]+)$/)?.[1];
    if (uid) {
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
  return ((await exchanged.json()) as { access_token: string }).access_token;
}

const FOLDER_TYPE = 'notes.folder';
const NOTE_TYPE = 'notes.note';

const folder = (store: MemoryProviders, ownerId: string, name: string) =>
  store.seed({ type: FOLDER_TYPE, ownerId, parentId: null, data: { name } });

const note = (store: MemoryProviders, parent: StoredEntity, title: string) =>
  store.seed({ type: NOTE_TYPE, ownerId: parent.ownerId, parentId: parent.id, data: { title } });

const artemis = (path: string) => core.api(path);

const conversations = (headers: Record<string, string> = {}) =>
  fetch(artemis(ARTEMIS_API_PATHS.conversations), { headers });

describe('who calls Artemis', () => {
  it('takes the session of the core, and nobody signed out', async () => {
    expect((await admin.request(artemis(ARTEMIS_API_PATHS.conversations))).status).toBe(200);
    expect((await conversations()).status).toBe(401);
  });

  it('refuses an app’s server, whatever it was granted', async () => {
    const app = await startTestApp(core.url, {
      manifest: { ...SAMPLE_MANIFEST, id: 'sample' },
    });
    apps.push(app);
    await enrollApp(core, admin, app);
    await signInToApp(admin, app);
    const authorization = `Bearer ${app.accessTokenOf(adaId)}`;

    expect((await conversations({ authorization })).status).toBe(403);
  });

  it('takes a native client allowed to use it, never to administer', async () => {
    const enrolled = await enrollNativeClient(core, admin, MANIFEST);
    expect(enrolled.status).toBe(200);
    const allowed = await signInNatively(admin, 'openid offline_access account:read artemis:use');
    expect((await conversations({ authorization: `Bearer ${allowed}` })).status).toBe(200);
    const developers = await fetch(
      artemis(fillPath(ARTEMIS_API_PATHS.compaction, { conversationId: randomUUID() })),
      { headers: { authorization: `Bearer ${allowed}` } },
    );
    expect(developers.status).toBe(403);

    // The device reads who it speaks to, and reaches entities as Artemis does.
    const bearer = { authorization: `Bearer ${allowed}` };
    const session = await fetch(artemis(ARTEMIS_API_PATHS.session), { headers: bearer });
    expect(await session.json()).toMatchObject({
      status: 'authenticated',
      appId: 'artemis',
      administrator: false,
      preferences: { locale: expect.any(String) },
    });
    expect(
      (await fetch(core.api(CORE_API_PATHS.entityProviders), { headers: bearer })).status,
    ).toBe(200);

    const without = await signInNatively(admin, 'openid offline_access account:read');
    expect(
      (
        await fetch(core.api(CORE_API_PATHS.entityProviders), {
          headers: { authorization: `Bearer ${without}` },
        })
      ).status,
    ).toBe(200);
    expect((await conversations({ authorization: `Bearer ${without}` })).status).toBe(403);
  });

  it('keeps its id to itself', async () => {
    const app = await startTestApp(core.url, {
      manifest: { ...SAMPLE_MANIFEST, id: 'artemis' },
    });
    apps.push(app);
    const refused = await admin.sendJson(core.api(CORE_WEB_API_PATHS.apps), {
      manifest: await app.manifest(),
    });
    expect(refused.status).toBe(409);
  });
});

describe('entities from the core’s own pages', () => {
  it('reaches an app the account never opened, and no other site can write with it', async () => {
    const notes = await startProviderApp(core, admin, 'notes', 'Notes');
    apps.push(notes.app);
    note(notes.store, folder(notes.store, adaId, 'Folder'), 'Note');
    const path = fillPath(CORE_API_PATHS.entities, { type: 'notes.note' });

    const response = await admin.request(core.api(path));
    expect(response.status).toBe(200);
    expect(response.headers.get('content-security-policy')).toContain('sandbox');
    expect(((await response.json()) as EntityList).entities).toHaveLength(1);

    // A session cookie another site's page would send along.
    const registered = await fetch(core.api(CORE_WEB_API_PATHS.registrations), {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: core.url },
      body: JSON.stringify({
        email: 'grace@example.com',
        name: 'Grace Hopper',
        password: TEST_PASSWORD,
      }),
    });
    const cookie = registered.headers
      .getSetCookie()
      .map((value) => value.split(';')[0])
      .join('; ');
    expect((await fetch(core.api(path), { headers: { cookie } })).status).toBe(200);
    const forged = await fetch(
      core.api(
        fillPath(CORE_API_PATHS.providerEntities, { type: 'notes.note', providerId: 'notes' }),
      ),
      {
        method: 'POST',
        headers: { cookie, origin: 'https://evil.example', 'content-type': 'text/plain' },
        body: '{}',
      },
    );
    expect(forged.status).toBe(403);
  });
});

describe('the bar', () => {
  it('is framed by the enrolled apps, and no other page is', async () => {
    const app = await startTestApp(core.url, { manifest: { ...SAMPLE_MANIFEST, id: 'sample' } });
    apps.push(app);
    await enrollApp(core, admin, app);
    const embed = await fetch(core.api('/bar'));
    expect(embed.headers.get('content-security-policy')).toContain(
      `frame-ancestors 'self' ${new URL(core.url).origin} ${new URL(app.url).origin}`,
    );
    expect(embed.headers.get('x-frame-options')).toBeNull();
    const account = await fetch(core.api('/account'));
    expect(account.headers.get('x-frame-options')).not.toBeNull();
  });
});
