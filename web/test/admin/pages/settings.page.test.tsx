import { fillPath } from '@ismou-workspace/contracts';
import { CORE_WEB_API_PATHS, type Invitation } from '@ismou-workspace/core-contracts';
import { stubFetch } from '@ismou-workspace/web-kit/testing';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CORE_WEB_PATHS } from '../../../src/app.paths';
import { ADMINISTRATOR, signedIn } from '../../support/fixtures';
import { renderRoute } from '../../support/render-route';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const CREATOR = { id: ADMINISTRATOR.account.id, name: ADMINISTRATOR.account.name };

const PENDING: Invitation = {
  id: '5e6f7a8b-9c0d-4e1f-8a2b-3c4d5e6f7a8b',
  email: 'grace@example.com',
  state: 'pending',
  createdAt: '2026-12-01T10:00:00.000Z',
  expiresAt: '2026-12-08T10:00:00.000Z',
  createdBy: CREATOR,
  usedAt: null,
  usedBy: null,
};

const USED: Invitation = {
  ...PENDING,
  id: '6f7a8b9c-0d1e-4f2a-9b3c-4d5e6f7a8b9c',
  email: null,
  state: 'used',
  usedAt: '2026-12-02T10:00:00.000Z',
  usedBy: { id: '7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d', name: 'Linus' },
};

function stubSignUpApi(invitations: Invitation[] = []) {
  let open = false;
  return stubFetch({
    ...signedIn(ADMINISTRATOR),
    [`GET ${CORE_WEB_API_PATHS.signUpSetting}`]: () => Response.json({ open }),
    [`PUT ${CORE_WEB_API_PATHS.signUpSetting}`]: ({ init }) => {
      open = (JSON.parse(String(init?.body)) as { open: boolean }).open;
      return Response.json({ open });
    },
    [`GET ${CORE_WEB_API_PATHS.invitations}`]: () => Response.json({ invitations }),
    [`POST ${CORE_WEB_API_PATHS.invitations}`]: () =>
      Response.json(
        {
          invitation: PENDING,
          url: `https://ismou.test${CORE_WEB_PATHS.register}?invitation=${'a'.repeat(43)}`,
        },
        { status: 201 },
      ),
    [`DELETE ${fillPath(CORE_WEB_API_PATHS.invitation, { invitationId: PENDING.id })}`]: () =>
      new Response(null, { status: 204 }),
  });
}

const sentTo = (fetchMock: ReturnType<typeof stubFetch>, method: string, path: string) =>
  fetchMock.mock.calls.find(
    ([url, init]) => init?.method === method && String(url).endsWith(path),
  )?.[1];

describe('SignUpSettingsPage', () => {
  it('opens sign-up to anyone', async () => {
    const fetchMock = stubSignUpApi();
    renderRoute(CORE_WEB_PATHS.settings);

    const toggle = await screen.findByRole('switch', { name: 'Anyone may sign up' });
    expect(toggle.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(toggle);

    await waitFor(() =>
      expect(sentTo(fetchMock, 'PUT', CORE_WEB_API_PATHS.signUpSetting)?.body).toBe(
        JSON.stringify({ open: true }),
      ),
    );
    await waitFor(() => expect(toggle.getAttribute('aria-checked')).toBe('true'));
    // Anyone may sign up: invitations have nothing left to do.
    expect(screen.queryByRole('button', { name: 'Create an invitation' })).toBeNull();
  });

  it('creates an invitation, and shows its link once', async () => {
    const fetchMock = stubSignUpApi();
    renderRoute(CORE_WEB_PATHS.settings);

    expect(await screen.findByText('No invitation yet.')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Create an invitation' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Email (optional)'), {
      target: { value: 'grace@example.com' },
    });
    fireEvent.click(within(dialog).getByRole('radio', { name: '30 days' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create the link' }));

    expect(await within(dialog).findByText('Invitation created')).toBeDefined();
    expect(within(dialog).getByText(/\/register\?invitation=a{43}/)).toBeDefined();
    expect(sentTo(fetchMock, 'POST', CORE_WEB_API_PATHS.invitations)?.body).toBe(
      JSON.stringify({ email: 'grace@example.com', expiresInDays: 30 }),
    );
  });

  it('refuses an invalid address before calling the API', async () => {
    const fetchMock = stubSignUpApi();
    renderRoute(CORE_WEB_PATHS.settings);

    fireEvent.click(await screen.findByRole('button', { name: 'Create an invitation' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Email (optional)'), {
      target: { value: 'not an email' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create the link' }));

    expect(await within(dialog).findByText('Enter a valid email address.')).toBeDefined();
    expect(sentTo(fetchMock, 'POST', CORE_WEB_API_PATHS.invitations)).toBeUndefined();
  });

  it('lists the invitations, and revokes a pending one', async () => {
    const fetchMock = stubSignUpApi([PENDING, USED]);
    renderRoute(CORE_WEB_PATHS.settings);

    expect(await screen.findByText('grace@example.com')).toBeDefined();
    expect(screen.getByText('Pending')).toBeDefined();
    expect(screen.getByText('Used')).toBeDefined();
    expect(screen.getByText(/^Used by Linus/)).toBeDefined();
    // Only the pending invitation can be revoked.
    expect(screen.queryByRole('button', { name: 'Actions for Anyone with the link' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Actions for grace@example.com' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Revoke' }));
    const dialog = await screen.findByRole('dialog', { name: 'Revoke this invitation?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Revoke' }));

    await waitFor(() =>
      expect(
        sentTo(
          fetchMock,
          'DELETE',
          fillPath(CORE_WEB_API_PATHS.invitation, { invitationId: PENDING.id }),
        ),
      ).toBeDefined(),
    );
  });
});
