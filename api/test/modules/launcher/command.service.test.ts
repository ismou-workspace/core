import type { AppManifestDeclaration } from '@ismou-workspace/contracts';
import {
  BAR_API_PATHS,
  type BarCommandList,
  CORE_PAGE_PATHS,
} from '@ismou-workspace/core-contracts';
import { createTestBrowser, type TestBrowser } from '@ismou-workspace/test-kit';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  EMPTY_SETTINGS,
  SAMPLE_MANIFEST,
  startTestApp,
  type TestApp,
} from '../../support/test-app';
import {
  enrollApp,
  register,
  signInToApp,
  startTestCore,
  type TestCore,
} from '../../support/test-core';

let core: TestCore;
let admin: TestBrowser;
let member: TestBrowser;
let apps: TestApp[];

beforeEach(async () => {
  core = await startTestCore();
  apps = [];
  admin = createTestBrowser();
  member = createTestBrowser();
  await register(core, admin, 'ada@example.com');
  await register(core, member, 'grace@example.com');
});

afterEach(async () => {
  for (const app of apps) await app.close();
  await core.close();
});

const MAIL: Partial<AppManifestDeclaration> = {
  id: 'mail',
  name: 'Mail',
  settings: { scopes: ['account'], place: 'apps' },
  commands: [
    {
      id: 'new-email',
      icon: 'envelope-simple',
      path: '/new?kind=mail',
      shortcut: 'c',
      accepts: 'text',
      suits: 'email',
    },
  ],
  messages: {
    en: { commands: { 'new-email': { label: 'Write to {text}', keywords: ['mail'] } } },
    fr: { commands: { 'new-email': { label: 'Écrire à {text}', keywords: ['courriel'] } } },
  },
};

async function enrollMail() {
  const app = await startTestApp(core.url, {
    manifest: { ...SAMPLE_MANIFEST, ...MAIL },
    settings: EMPTY_SETTINGS,
  });
  apps.push(app);
  await enrollApp(core, admin, app);
  return app;
}

async function commandsOf(browser: TestBrowser, locale?: string) {
  const query = locale ? `?locale=${locale}` : '';
  const response = await browser.request(core.api(`${BAR_API_PATHS.commands}${query}`));
  expect(response.status).toBe(200);
  return ((await response.json()) as BarCommandList).commands;
}

describe('commands', () => {
  it('offers the commands of the apps the account allowed, in its language', async () => {
    const mail = await enrollMail();
    await signInToApp(admin, mail);

    const [first] = await commandsOf(admin, 'fr');

    expect(first).toEqual({
      id: 'mail:new-email',
      app: { id: 'mail', name: 'Mail', iconUrl: expect.stringContaining('/') },
      icon: 'envelope-simple',
      label: 'Écrire à {text}',
      keywords: ['courriel'],
      shortcut: 'c',
      accepts: 'text',
      suits: 'email',
      run: { kind: 'open', url: `${mail.url}/new?kind=mail` },
    });
    expect((await commandsOf(member)).map(({ id }) => id)).not.toContain('mail:new-email');
  });

  it('adds its own: the apps, their settings, the core’s pages and actions', async () => {
    await enrollMail();

    const commands = await commandsOf(member);

    expect(commands.map(({ id }) => id)).toEqual([
      'core:go-artemis',
      'core:go-mail',
      'core:settings-artemis',
      'core:settings-mail',
      'core:account-settings',
      'core:sources',
      'core:toggle-compact-rows',
      'core:shortcuts',
      'core:sign-out',
    ]);
    expect(commands.find(({ id }) => id === 'core:settings-mail')).toMatchObject({
      label: 'Mail settings',
      run: {
        kind: 'open',
        url: core.api(CORE_PAGE_PATHS.settingsApp.replace(':appId', 'mail')),
      },
    });
    expect((await commandsOf(admin)).map(({ id }) => id)).toContain('core:admin');
  });

  it('is for the core’s session only', async () => {
    const response = await fetch(core.api(BAR_API_PATHS.commands));

    expect(response.status).toBe(401);
  });
});
