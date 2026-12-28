import { CORE_SETTINGS_PATHS } from '@ismou-workspace/contracts';
import type { AccountWithPermissions } from '@ismou-workspace/core-contracts';
import { type StubbedRoutes, stubFetch } from '@ismou-workspace/web-kit/testing';
import { MEMBER, signedIn } from './fixtures';
import { renderRoute } from './render-route';

export const json = (body: unknown, init?: ResponseInit) => Response.json(body, init);

/** An account holding these administration rights, and no other. */
export const holding = (
  ...rights: AccountWithPermissions['permissions']
): AccountWithPermissions => ({ ...MEMBER, permissions: [...MEMBER.permissions, ...rights] });

export const corePage = (name: string) => `/api/settings/core/administration/pages/${name}`;

export const settingsIndex = (...apps: unknown[]): StubbedRoutes => ({
  [`GET ${CORE_SETTINGS_PATHS.index}`]: () => json({ apps }),
});

export const CORE_APP = {
  id: 'core',
  name: 'Ismou',
  iconUrl: 'http://core.test/brand/settings.svg',
  tint: null,
  place: 'apps',
  scopes: {
    administration: {
      state: 'ready',
      overview: { summary: '3 accounts, 1 pending invitation', entries: [] },
    },
  },
};

export const app = (over: Record<string, unknown> = {}) => ({
  id: 'mail',
  name: 'Mail',
  description: null,
  url: 'https://mail.home.test',
  permissions: ['account:read'],
  types: [],
  provides: {},
  kinds: {},
  handles: {},
  listed: true,
  providers: {},
  tint: 'blue',
  goKey: null,
  settings: null,
  commands: [],
  opens: {},
  search: null,
  iconUrl: 'http://core.test/icon.svg',
  enrolledAt: '2026-12-01T10:00:00.000Z',
  pendingUpdate: null,
  ...over,
});

export const installation = (over: Record<string, unknown> = {}) => ({
  appId: 'mail',
  repositoryId: 'r1',
  name: 'Mail',
  version: '1.0.0',
  platform: '1.0.0',
  update: null,
  url: 'https://mail.home.test',
  state: 'running',
  error: null,
  enrolled: true,
  installedAt: '2026-12-01T10:00:00.000Z',
  ...over,
});

export const coreStatus = (over: Record<string, unknown> = {}) => ({
  version: '1.0.0',
  updatable: true,
  reason: null,
  release: { status: 'up-to-date' },
  update: { state: 'idle', version: null, error: null },
  lastUpdate: null,
  ...over,
});

export function showAdmin(path: string, account: AccountWithPermissions, routes: StubbedRoutes) {
  const fetch = stubFetch({ ...signedIn(account), ...routes });
  return { router: renderRoute(path), fetch };
}
