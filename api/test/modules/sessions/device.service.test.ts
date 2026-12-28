import { CORE_WEB_API_PATHS, type CurrentAccountResponse } from '@ismou-workspace/core-contracts';
import { createTestBrowser, type TestBrowser } from '@ismou-workspace/test-kit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SESSION_UNDO_MS } from '../../../src/modules/sessions/browser-session.service';
import { enrollNativeClient } from '../../support/core-settings';
import { type ProviderApp, startProviderApp } from '../../support/entity-consumer';
import { MANIFEST, refreshNative, signInNativeClient } from '../../support/native-client';
import { PROTECTED_PATH } from '../../support/test-app';
import {
  register,
  signInToApp,
  startTestCore,
  TEST_PASSWORD,
  type TestCore,
} from '../../support/test-core';

const FIREFOX = 'Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0';
const CHROME =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';

let core: TestCore;
let notes: ProviderApp;
let laptop: TestBrowser;
let desktop: TestBrowser;
let accountId: string;

/** Signs a new browser in, as the sign-in page does, under its user agent. */
async function signIn(userAgent: string) {
  const browser = createTestBrowser();
  const response = await browser.request(core.api(CORE_WEB_API_PATHS.sessions), {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'user-agent': userAgent },
    body: JSON.stringify({ email: 'ada@example.com', password: TEST_PASSWORD }),
  });
  expect(response.status).toBe(200);
  return browser;
}

beforeEach(async () => {
  core = await startTestCore();
  const admin = createTestBrowser();
  accountId = (await register(core, admin, 'ada@example.com')).account.id;
  notes = await startProviderApp(core, admin, 'notes', 'Notes');
  // Registration signed one browser in already: out, so the list holds what each test opens.
  await admin.request(core.api(CORE_WEB_API_PATHS.currentSession), { method: 'DELETE' });
  laptop = await signIn(FIREFOX);
  desktop = await signIn(CHROME);
});

afterEach(async () => {
  vi.useRealTimers();
  await notes.app.close();
  await core.close();
});

const signedIn = async (browser: TestBrowser) => {
  const response = await browser.request(core.api(CORE_WEB_API_PATHS.currentSession));
  return ((await response.json()) as CurrentAccountResponse).current !== null;
};

const appStatus = async (browser: TestBrowser) =>
  (await browser.request(notes.app.endpoint(PROTECTED_PATH))).status;

const browserNamed = (browser: string) => {
  const found = core.devices
    .list(accountId)
    .find((device) => device.kind === 'browser' && device.browser === browser);
  if (!found) throw new Error(`No ${browser}.`);
  return found.id;
};

/** A phone signing in through the laptop's browser. */
async function signInPhone(device?: string) {
  await enrollNativeClient(core, laptop, MANIFEST);
  return signInNativeClient(core, laptop, MANIFEST.id, { device, inspect: true });
}

describe('devices', () => {
  it('are listed together: two browsers and a native client', async () => {
    const { consent } = await signInPhone('Pixel 9');

    expect(consent?.app).toMatchObject({ device: 'Pixel 9' });
    expect(core.devices.list(accountId)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: 'browser', browser: 'Firefox', system: 'Linux' }),
        expect.objectContaining({ kind: 'browser', browser: 'Chrome', system: 'Windows' }),
        expect.objectContaining({ kind: 'native', clientId: MANIFEST.id, name: 'Pixel 9' }),
      ]),
    );
    expect(core.devices.list(accountId)).toHaveLength(3);
  });

  it('names a native client that says nothing after the client, and refuses a long name', async () => {
    await signInPhone();
    expect(core.devices.list(accountId)).toContainEqual(
      expect.objectContaining({ kind: 'native', name: MANIFEST.name }),
    );
    await expect(signInPhone('x'.repeat(61))).rejects.toThrow();
  });

  it('see a native client again when it refreshes its tokens', async () => {
    const { tokens } = await signInPhone();
    const lastSeen = () =>
      core.devices
        .list(accountId)
        .find((device) => device.kind === 'native')
        ?.lastSeenAt.getTime();
    const signedInAt = lastSeen() ?? 0;
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.advanceTimersByTime(60_000);

    expect((await refreshNative(core, MANIFEST.id, tokens.refresh_token)).status).toBe(200);

    expect(lastSeen()).toBeGreaterThanOrEqual(signedInAt + 60_000);
  });

  it('sign a browser out of the core and of its apps, and no other', async () => {
    await signInToApp(laptop, notes.app);
    await signInToApp(desktop, notes.app);

    expect(core.devices.signOut(accountId, browserNamed('Firefox'))).toBe('browser');

    expect(await signedIn(laptop)).toBe(false);
    await vi.waitFor(async () => expect(await appStatus(laptop)).toBe(401));
    expect(await signedIn(desktop)).toBe(true);
    expect(await appStatus(desktop)).toBe(200);
  });

  it('bring a browser back within a minute, its apps signing in again by themselves', async () => {
    await signInToApp(laptop, notes.app);
    const id = browserNamed('Firefox');
    core.devices.signOut(accountId, id);
    await vi.waitFor(async () => expect(await appStatus(laptop)).toBe(401));

    expect(core.devices.undoSignOut(accountId, id)).toBe(true);

    expect(await signedIn(laptop)).toBe(true);
    expect((await signInToApp(laptop, notes.app)).consentAsked).toBe(false);
    expect(await appStatus(laptop)).toBe(200);
  });

  it('bring nothing back after a minute', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const id = browserNamed('Firefox');
    core.devices.signOut(accountId, id);
    vi.advanceTimersByTime(SESSION_UNDO_MS);

    expect(core.devices.undoSignOut(accountId, id)).toBe(false);
    expect(await signedIn(laptop)).toBe(false);
  });

  it('sign a native client out for good, leaving the browser it signed in through', async () => {
    const { tokens } = await signInPhone();
    const phone = core.devices.list(accountId).find((device) => device.kind === 'native');

    expect(core.devices.signOut(accountId, phone?.id ?? '')).toBe('native');

    expect((await refreshNative(core, MANIFEST.id, tokens.refresh_token)).status).toBe(400);
    expect(core.devices.list(accountId).map((device) => device.kind)).toEqual([
      'browser',
      'browser',
    ]);
    expect(await signedIn(laptop)).toBe(true);
  });

  it('keep a native client signed in when the browser it came through is signed out', async () => {
    const { tokens } = await signInPhone();

    core.devices.signOut(accountId, browserNamed('Firefox'));

    expect((await refreshNative(core, MANIFEST.id, tokens.refresh_token)).status).toBe(200);
  });

  it('forget a native client whose grant was revoked', async () => {
    const { tokens } = await signInPhone();
    await fetch(core.api('/oidc/token/revocation'), {
      method: 'POST',
      body: new URLSearchParams({ client_id: MANIFEST.id, token: tokens.refresh_token }),
    });

    expect(core.devices.list(accountId).map((device) => device.kind)).toEqual([
      'browser',
      'browser',
    ]);
  });

  it('sign every device out at once', async () => {
    const { tokens } = await signInPhone();
    await signInToApp(desktop, notes.app);
    core.devices.endOthers(accountId);

    expect(core.devices.list(accountId)).toEqual([]);
    expect(await signedIn(desktop)).toBe(false);
    await vi.waitFor(async () => expect(await appStatus(desktop)).toBe(401));
    expect((await refreshNative(core, MANIFEST.id, tokens.refresh_token)).status).toBe(400);
  });

  it('are no one else’s to sign out', async () => {
    expect(core.devices.signOut('someone-else', browserNamed('Firefox'))).toBeUndefined();
    expect(await signedIn(laptop)).toBe(true);
  });
});
