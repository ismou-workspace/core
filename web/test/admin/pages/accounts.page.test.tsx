import { ADMIN_PERMISSIONS, fillPath } from '@ismou-workspace/contracts';
import { CORE_WEB_API_PATHS } from '@ismou-workspace/core-contracts';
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

const GRACE = {
  account: { ...MEMBER.account, id: '2d7f3c0a-5e6f-4a81-8cbd-3e4f5a6b7c8d', name: 'Grace Hopper' },
  permissions: [...MEMBER.permissions, ADMIN_PERMISSIONS[0]],
};

const READER = {
  ...MEMBER,
  permissions: [...MEMBER.permissions, 'admin:accounts:read' as const],
};

const accountsRoute = {
  [`GET ${CORE_WEB_API_PATHS.accounts}`]: () => Response.json({ accounts: [ADMINISTRATOR, GRACE] }),
};

describe('AccountsPage', () => {
  it('lists the accounts, and lets nobody edit their own permissions', async () => {
    stubFetch({ ...signedIn(ADMINISTRATOR), ...accountsRoute });
    renderRoute(CORE_WEB_PATHS.accounts);

    expect(await screen.findByText('2 users')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Edit permissions of Grace Hopper' })).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Edit permissions of Ada Lovelace' })).toBeNull();
  });

  it('filters the accounts by name or email, from the address', async () => {
    stubFetch({ ...signedIn(ADMINISTRATOR), ...accountsRoute });
    renderRoute(`${CORE_WEB_PATHS.accounts}?q=GRACE`);

    expect(await screen.findByText('1 of 2 users')).toBeDefined();
    const list = screen.getByRole('region', { name: 'Users' });
    expect(within(list).getByText('Grace Hopper')).toBeDefined();
    expect(within(list).queryByText('Ada Lovelace')).toBeNull();
  });

  it('is read-only without admin:accounts:write, and closed without admin:accounts:read', async () => {
    stubFetch({ ...signedIn(READER), ...accountsRoute });
    renderRoute(CORE_WEB_PATHS.accounts);
    expect(await screen.findByText('2 users')).toBeDefined();
    expect(screen.queryByRole('button', { name: /^Edit permissions of/ })).toBeNull();

    cleanup();
    stubFetch({ ...signedIn(MEMBER), ...accountsRoute });
    renderRoute(CORE_WEB_PATHS.accounts);
    expect(await screen.findByText('Only an administrator can view users.')).toBeDefined();
  });

  it('saves the administration rights ticked, starting from the ones the account has', async () => {
    const fetchMock = stubFetch({
      ...signedIn(ADMINISTRATOR),
      ...accountsRoute,
      [`PUT ${fillPath(CORE_WEB_API_PATHS.accountPermissions, { accountId: GRACE.account.id })}`]:
        () => Response.json(GRACE),
    });
    renderRoute(CORE_WEB_PATHS.accounts);

    fireEvent.click(
      await screen.findByRole('button', { name: 'Edit permissions of Grace Hopper' }),
    );
    const dialog = await screen.findByRole('dialog');
    const boxes = within(dialog).getAllByRole('checkbox');
    expect(boxes).toHaveLength(ADMIN_PERMISSIONS.length);
    expect(boxes.map((box) => box.getAttribute('aria-checked'))).toEqual(
      ADMIN_PERMISSIONS.map((_, index) => String(index === 0)),
    );
    const second = boxes[1];
    if (!second) throw new Error('No second permission.');
    fireEvent.click(second);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      const put = fetchMock.mock.calls.find(([, init]) => init?.method === 'PUT');
      expect(JSON.parse(String(put?.[1]?.body))).toEqual({
        permissions: [ADMIN_PERMISSIONS[0], ADMIN_PERMISSIONS[1]],
      });
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });
});
