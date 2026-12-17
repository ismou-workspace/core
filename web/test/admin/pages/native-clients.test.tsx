import { fillPath } from '@ismou-workspace/contracts';
import {
  CORE_UPDATE_API_PATHS,
  CORE_WEB_API_PATHS,
  type CoreStatus,
  type EnrolledNativeClient,
  MARKETPLACE_API_PATHS,
} from '@ismou-workspace/core-contracts';
import { stubFetch } from '@ismou-workspace/web-kit/testing';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CORE_WEB_PATHS } from '../../../src/app.paths';
import { ADMINISTRATOR, MEMBER, signedIn } from '../../support/fixtures';
import { renderRoute } from '../../support/render-route';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const BUILT_IN: EnrolledNativeClient = {
  id: 'ismou-mobile',
  name: 'Ismou Mobile',
  description: 'Ismou on your phone.',
  permissions: ['account:read', 'account:write'],
  redirectUris: ['com.ismou.mobile:/callback'],
  enrolledAt: '2026-12-02T10:00:00.000Z',
  builtIn: true,
};

const THIRD_PARTY: EnrolledNativeClient = {
  ...BUILT_IN,
  id: 'notes-mobile',
  name: 'Notes Mobile',
  description: null,
  permissions: ['account:read'],
  builtIn: false,
};

/** Ismou up to date: the page's core section has nothing to offer. */
const CORE: CoreStatus = {
  version: '0.11.0',
  updatable: true,
  release: { status: 'up-to-date' },
  update: { state: 'idle', version: null, error: null },
  lastUpdate: null,
};

const READER = { ...MEMBER, permissions: [...MEMBER.permissions, 'admin:apps:read' as const] };

/** The apps page, which also lists the installed applications. */
function stubApi(user: typeof ADMINISTRATOR, clients: EnrolledNativeClient[]) {
  let remaining = clients;
  return stubFetch({
    ...signedIn(user),
    [`GET ${CORE_WEB_API_PATHS.apps}`]: () => Response.json({ apps: [] }),
    [`GET ${MARKETPLACE_API_PATHS.installations}`]: () => Response.json({ installations: [] }),
    [`GET ${CORE_UPDATE_API_PATHS.update}`]: () => Response.json(CORE),
    [`GET ${CORE_WEB_API_PATHS.nativeClients}`]: () => Response.json({ clients: remaining }),
    [`DELETE ${fillPath(CORE_WEB_API_PATHS.nativeClient, { clientId: THIRD_PARTY.id })}`]: () => {
      remaining = remaining.filter(({ id }) => id !== THIRD_PARTY.id);
      return new Response(null, { status: 204 });
    },
  });
}

describe('installed applications', () => {
  it('flags the built-in ones, and offers no revocation of them', async () => {
    stubApi(ADMINISTRATOR, [BUILT_IN]);
    renderRoute(CORE_WEB_PATHS.apps);

    expect(await screen.findByText('Ismou Mobile')).toBeDefined();
    expect(screen.getByText('Built in')).toBeDefined();
    expect(screen.getByText('2 permissions')).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Actions for Ismou Mobile' })).toBeNull();
  });

  it('revokes an installed application once confirmed, and drops it from the list', async () => {
    const fetchMock = stubApi(ADMINISTRATOR, [BUILT_IN, THIRD_PARTY]);
    renderRoute(CORE_WEB_PATHS.apps);

    fireEvent.click(await screen.findByRole('button', { name: 'Actions for Notes Mobile' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Revoke' }));
    const dialog = await screen.findByRole('dialog', { name: 'Revoke Notes Mobile?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Revoke' }));

    await waitFor(() => expect(screen.queryByText('Notes Mobile')).toBeNull());
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(true);
    expect(screen.getByText('Ismou Mobile')).toBeDefined();
  });

  it('shows them read-only to whoever cannot write apps', async () => {
    stubApi(READER, [THIRD_PARTY]);
    renderRoute(CORE_WEB_PATHS.apps);

    expect(await screen.findByText('Notes Mobile')).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Actions for Notes Mobile' })).toBeNull();
  });
});
