import {
  CORE_API_PATHS,
  CORE_PERMISSIONS,
  DEFAULT_PREFERENCES,
  type Launcher,
} from '@ismou-workspace/contracts';
import { type AccountWithPermissions, CORE_WEB_API_PATHS } from '@ismou-workspace/core-contracts';
import type { StubbedRoutes } from '@ismou-workspace/web-kit/testing';

export const ADMINISTRATOR: AccountWithPermissions = {
  account: {
    id: '0b5f1a8e-3c4d-4e6f-8a9b-1c2d3e4f5a6b',
    email: 'ada@example.com',
    name: 'Ada Lovelace',
    avatar: { kind: 'generated', seed: '7d9e2c41-5b3a-4f8e-9c1d-2a3b4c5d6e7f' },
  },
  permissions: [...CORE_PERMISSIONS],
};

export const MEMBER: AccountWithPermissions = {
  account: {
    id: '1c6e2b9f-4d5e-4f70-9bac-2d3e4f5a6b7c',
    email: 'alan@example.com',
    name: 'Alan Turing',
    avatar: { kind: 'generated', seed: '8e0f3d52-6c4b-4a9f-8d2e-3b4c5d6e7f80' },
  },
  permissions: ['account:read', 'account:write', 'directory:read'],
};

export const LAUNCHER: Launcher = {
  entries: [
    {
      id: 'settings',
      kind: 'settings',
      name: 'Settings',
      url: 'http://core.test/settings',
      iconUrl: 'http://core.test/brand/settings.svg',
      hasSettings: false,
      tint: null,
    },
  ],
  bar: { url: 'http://core.test/bar' },
  administers: false,
  opens: [],
};

/** What every signed-in page fetches: the session and the app switcher's launcher. */
export function signedIn(current: AccountWithPermissions): StubbedRoutes {
  return {
    [`GET ${CORE_WEB_API_PATHS.currentSession}`]: () =>
      Response.json({ current, preferences: DEFAULT_PREFERENCES }),
    [`GET ${CORE_API_PATHS.launcher}`]: () => Response.json(LAUNCHER),
  };
}
