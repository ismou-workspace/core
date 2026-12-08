import { CORE_WEB_API_PATHS } from '@ismou-workspace/core-contracts';
import { stubFetch } from '@ismou-workspace/web-kit/testing';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CORE_WEB_PATHS } from '../../../src/app.paths';
import { MEMBER, signedIn } from '../../support/fixtures';
import { renderRoute } from '../../support/render-route';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function submitPasswords(current: string, next: string, confirmation: string) {
  fireEvent.change(await screen.findByLabelText('Current password'), {
    target: { value: current },
  });
  fireEvent.change(screen.getByLabelText('New password'), { target: { value: next } });
  fireEvent.change(screen.getByLabelText('Confirm the new password'), {
    target: { value: confirmation },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Change password' }));
}

describe('SecurityPage', () => {
  it('changes the password', async () => {
    const fetchMock = stubFetch({
      ...signedIn(MEMBER),
      [`PUT ${CORE_WEB_API_PATHS.currentAccountPassword}`]: () =>
        new Response(null, { status: 204 }),
    });
    renderRoute(CORE_WEB_PATHS.security);

    await submitPasswords(
      'correct horse battery',
      'a brand new passphrase',
      'a brand new passphrase',
    );

    expect(await screen.findByText('Password changed')).toBeDefined();
    const change = fetchMock.mock.calls.find(([, init]) => init?.method === 'PUT');
    expect(change?.[1]?.body).toBe(
      JSON.stringify({
        currentPassword: 'correct horse battery',
        newPassword: 'a brand new passphrase',
      }),
    );
  });

  it('checks the new password and its confirmation before calling the API', async () => {
    const fetchMock = stubFetch(signedIn(MEMBER));
    renderRoute(CORE_WEB_PATHS.security);

    await submitPasswords('', 'short', 'different');

    expect(screen.getByText('Enter your current password.')).toBeDefined();
    expect(screen.getByText('Use at least 10 characters.')).toBeDefined();
    expect(screen.getByText('The two passwords differ.')).toBeDefined();
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'PUT')).toBe(false);
  });

  it('shows a wrong current password', async () => {
    stubFetch({
      ...signedIn(MEMBER),
      [`PUT ${CORE_WEB_API_PATHS.currentAccountPassword}`]: () =>
        Response.json({ error: { message: 'The password is wrong.' } }, { status: 403 }),
    });
    renderRoute(CORE_WEB_PATHS.security);

    await submitPasswords('not mine', 'a brand new passphrase', 'a brand new passphrase');

    expect(await screen.findByText('The password is wrong.')).toBeDefined();
  });
});
