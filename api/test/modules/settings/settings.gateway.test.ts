import { CORE_SETTINGS_PATHS, fillPath, type SettingsAppList } from '@ismou-workspace/contracts';
import { createLogger } from '@ismou-workspace/server-kit';
import { createTestBrowser, type TestBrowser } from '@ismou-workspace/test-kit';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SETTINGS_ANSWER_BYTES } from '../../../src/modules/settings/settings.gateway';
import { startSettingsApp } from '../../support/settings-app';
import {
  register,
  signInToApp,
  startTestCore,
  TEST_PASSWORD,
  type TestCore,
} from '../../support/test-core';

/* An app that fails, lies or stalls, and what the core keeps of what passes: nothing. */

let core: TestCore;
let admin: TestBrowser;
let notes: Awaited<ReturnType<typeof startSettingsApp>>;
/** Every line the core logged. */
let logged: string[];
/** What answers in the app's place, while set. */
let instead: ((request: Request) => Promise<Response>) | undefined;

beforeEach(async () => {
  logged = [];
  instead = undefined;
  core = await startTestCore({
    logger: createLogger({
      name: 'core',
      level: 'trace',
      destination: { write: (line) => void logged.push(line) },
    }),
    fetch: (input, init) => {
      const request = new Request(input, init);
      const settings = new URL(request.url).pathname.startsWith('/api/platform/settings/');
      return settings && instead ? instead(request) : fetch(request);
    },
  });
  admin = createTestBrowser();
  await register(core, admin, 'ada@example.com');
  notes = await startSettingsApp(core, admin);
  await signInToApp(admin, notes.app);
});

afterEach(async () => {
  await notes.app.close();
  await core.close();
});

const page = () =>
  admin.request(
    core.api(
      fillPath(CORE_SETTINGS_PATHS.page, { appId: 'notes', scope: 'account', page: 'main' }),
    ),
  );

const answering =
  (body: unknown, status = 200) =>
  async () =>
    Response.json(body, { status });

const VALID = { title: 'Notes', blocks: [] };

describe('an app answering its settings', () => {
  it.each([
    ['fails', answering({ error: { message: 'secret detail' } }, 500)],
    ['refuses the core', answering({ error: { message: 'secret detail' } }, 401)],
    ['answers no JSON', async () => new Response('<html>')],
    ['answers off contract', answering({ title: 'Notes', blocks: 'none' })],
    ['answers too much', answering({ ...VALID, description: 'x'.repeat(SETTINGS_ANSWER_BYTES) })],
    [
      'names a path off itself',
      answering({
        ...VALID,
        blocks: [
          {
            block: 'custom',
            id: 'map',
            title: 'Map',
            path: '//evil.example/x',
            fallback: { label: 'Open', path: '/map' },
          },
        ],
      }),
    ],
    [
      'redirects',
      async () => new Response(null, { status: 302, headers: { location: '/elsewhere' } }),
    ],
    [
      'is stopped',
      async () => {
        throw new TypeError('fetch failed');
      },
    ],
  ])('is not responding when it %s', async (_, answer) => {
    instead = answer;

    const response = await page();

    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: { message: "Notes isn't responding." } });
  });

  it('has a refusal passed on with its message and fields only', async () => {
    instead = answering({ error: { message: 'Gone.', stack: 'secret detail' } }, 404);

    const response = await page();

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: { message: 'Gone.' } });
  });

  it('gets a token for one account and scope, and the core’s own parameters', async () => {
    let asked: Request | undefined;
    instead = async (request) => {
      asked = request;
      return Response.json(VALID);
    };

    await admin.request(
      `${core.api(fillPath(CORE_SETTINGS_PATHS.page, { appId: 'notes', scope: 'account', page: 'main' }))}?of=m1&locale=xx&vocabulary=99&other=1`,
    );

    const url = new URL(asked?.url ?? '');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      of: 'm1',
      locale: 'en',
      vocabulary: '1',
    });
    expect(asked?.headers.get('cookie')).toBeNull();
    expect(asked?.headers.get('authorization')).toMatch(/^Bearer ey/);
  });

  it('is told in the token whether the account administers the platform’s apps', async () => {
    const claims: unknown[] = [];
    instead = async (request) => {
      const payload = request.headers.get('authorization')?.split('.')[1] ?? '';
      claims.push(JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')));
      return Response.json(VALID);
    };
    const member = createTestBrowser();
    await register(core, member, 'grace@example.com', 'Grace Hopper');
    await signInToApp(member, notes.app);

    await page();
    await member.request(
      core.api(
        fillPath(CORE_SETTINGS_PATHS.page, { appId: 'notes', scope: 'account', page: 'main' }),
      ),
    );

    expect(claims).toEqual([
      expect.objectContaining({ administrator: true }),
      expect.not.objectContaining({ administrator: expect.anything() }),
    ]);
  });

  it('is listed as unreachable when it takes too long, holding nothing back', async () => {
    instead = (request) =>
      new Promise((_, reject) => {
        request.signal.addEventListener('abort', () => reject(request.signal.reason));
      });

    const { apps } = (await (
      await admin.request(core.api(CORE_SETTINGS_PATHS.index))
    ).json()) as SettingsAppList;

    expect(apps[0]?.scopes).toEqual({
      account: { state: 'unreachable' },
      administration: { state: 'unreachable' },
    });
  }, 10_000);

  it('leaves no value, password or query in the core’s log', async () => {
    const secret = 'a-very-secret-value';
    await admin.request(
      `${core.api(fillPath(CORE_SETTINGS_PATHS.page, { appId: 'notes', scope: 'account', page: 'main' }))}?of=${secret}`,
    );
    const action = core.api(
      fillPath(CORE_SETTINGS_PATHS.action, { appId: 'notes', scope: 'account', action: 'wipe' }),
    );
    await admin.sendJson(action, { input: { key: secret }, password: TEST_PASSWORD });
    instead = async () => new Response(secret);
    await page();

    expect(logged.length).toBeGreaterThan(0);
    expect(logged.join('')).not.toContain(secret);
    expect(logged.join('')).not.toContain(TEST_PASSWORD);
  });
});
