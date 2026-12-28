import { createSettingsHandler } from '@ismou-workspace/app-server';
import { ADMIN_PERMISSIONS } from '@ismou-workspace/contracts';
import type { AccountWithPermissions } from '@ismou-workspace/core-contracts';
import { describe, expect, it } from 'vitest';
import {
  type BuiltInSettings,
  createSettingsService,
} from '../../../src/modules/settings/settings.service';

/* Who may ask what of the settings the core answers itself (apps: see the routes). */

const account = (permissions: readonly string[]) =>
  ({ account: { id: 'ada' }, permissions }) as unknown as AccountWithPermissions;
const MEMBER = account([]);
const ADMINISTRATOR = account(ADMIN_PERMISSIONS);

const definition = (title: string) => ({
  overview: () => ({ summary: title, entries: [] }),
  pages: { main: { page: () => ({ title, blocks: [] }) } },
});
const wiped: string[] = [];
const handler = createSettingsHandler({
  account: {
    ...definition('Yours'),
    actions: {
      wipe: {
        password: true,
        run: ({ accountId }) => {
          wiped.push(accountId);
          return {};
        },
      },
    },
  },
  administration: definition('Everyone’s'),
});

const builtIn = (id: string, more: Partial<BuiltInSettings> = {}): BuiltInSettings => ({
  id,
  name: id,
  iconUrl: `http://core.test/${id}.svg`,
  tint: null,
  place: 'apps',
  scopes: ['account', 'administration'],
  handler: () => handler,
  ...more,
});

const service = createSettingsService({
  builtIns: [
    builtIn('core', { last: true }),
    builtIn('artemis', { administration: 'admin:apps:write' }),
  ],
  gateway: { handlerFor: () => handler },
  appFields: { fill: (answer) => answer, of: () => [], lists: () => true },
  appService: { list: () => [], find: () => undefined },
  consents: { exists: () => false },
  accountService: { findPreferences: () => undefined, verifyPassword: async () => {} },
});

const page = (current: AccountWithPermissions, appId: string, scope: 'administration') =>
  service.page({ current, sessionToken: 'token', appId, scope }, 'main');

describe('the settings the core answers itself', () => {
  it('leave the assistant’s administration to those who administer apps', async () => {
    await expect(page(MEMBER, 'artemis', 'administration')).rejects.toMatchObject({
      status: 403,
    });
    await expect(page(ADMINISTRATOR, 'artemis', 'administration')).resolves.toMatchObject({
      title: 'Everyone’s',
    });
  });

  it('need the password checked for an action declared to, whatever the page says', async () => {
    const act = (password?: string) =>
      service.act({
        current: MEMBER,
        sessionToken: 'token',
        appId: 'core',
        scope: 'account',
        action: 'wipe',
        call: { input: {} },
        password,
        files: {},
      });

    await expect(act()).rejects.toMatchObject({ status: 403 });
    expect(wiped).toEqual([]);
    await act('secret');
    expect(wiped).toEqual(['ada']);
  });

  it('leave the rights on the core’s pages to the pages themselves', async () => {
    await expect(page(MEMBER, 'core', 'administration')).resolves.toBeDefined();
  });

  it('are listed with the assistant before the apps and the core after', async () => {
    const { apps } = await service.index({ current: MEMBER, sessionToken: 'token' });

    expect(apps.map(({ id, scopes }) => [id, Object.keys(scopes)])).toEqual([
      ['artemis', ['account']],
      ['core', ['account', 'administration']],
    ]);
  });
});
