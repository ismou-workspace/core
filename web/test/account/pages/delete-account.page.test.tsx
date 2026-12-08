import { CORE_WEB_API_PATHS } from '@ismou-workspace/core-contracts';
import { navigateToUrl } from '@ismou-workspace/web-kit';
import { stubFetch } from '@ismou-workspace/web-kit/testing';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CORE_WEB_PATHS } from '../../../src/app.paths';
import { ADMINISTRATOR, MEMBER, signedIn } from '../../support/fixtures';
import { renderRoute } from '../../support/render-route';

vi.mock('@ismou-workspace/web-kit', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@ismou-workspace/web-kit')>()),
  navigateToUrl: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.mocked(navigateToUrl).mockClear();
});

async function confirmDeletion(password: string) {
  fireEvent.click(await screen.findByRole('button', { name: 'Delete my account' }));
  const dialog = await screen.findByRole('dialog', { name: 'Delete your account for good?' });
  fireEvent.change(within(dialog).getByLabelText('Password'), { target: { value: password } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Delete my account' }));
  return dialog;
}

describe('DeleteAccountPage', () => {
  it('explains the consequences, then deletes the account with its password', async () => {
    const fetchMock = stubFetch({
      ...signedIn(MEMBER),
      [`DELETE ${CORE_WEB_API_PATHS.currentAccount}`]: () => new Response(null, { status: 204 }),
    });
    renderRoute(CORE_WEB_PATHS.accountDeletion);

    expect(
      await screen.findByText(
        'You are signed out of Ismou and of every application, on every device.',
      ),
    ).toBeDefined();
    await confirmDeletion('correct horse battery');

    await waitFor(() => expect(navigateToUrl).toHaveBeenCalledWith(CORE_WEB_PATHS.signIn));
    const deletion = fetchMock.mock.calls.find(([, init]) => init?.method === 'DELETE');
    expect(deletion?.[1]?.body).toBe(JSON.stringify({ password: 'correct horse battery' }));
  });

  it('shows why the core refused', async () => {
    stubFetch({
      ...signedIn(ADMINISTRATOR),
      [`DELETE ${CORE_WEB_API_PATHS.currentAccount}`]: () =>
        Response.json(
          { error: { message: 'This is the last account holding "admin:accounts:write".' } },
          { status: 409 },
        ),
    });
    renderRoute(CORE_WEB_PATHS.accountDeletion);

    const dialog = await confirmDeletion('correct horse battery');

    expect(
      await within(dialog).findByText('This is the last account holding "admin:accounts:write".'),
    ).toBeDefined();
    expect(navigateToUrl).not.toHaveBeenCalled();
  });

  it('requires the password', async () => {
    const fetchMock = stubFetch(signedIn(MEMBER));
    renderRoute(CORE_WEB_PATHS.accountDeletion);

    const dialog = await confirmDeletion('');

    expect(within(dialog).getByText('Enter your password.')).toBeDefined();
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(false);
  });
});
