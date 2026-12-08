import { CORE_WEB_API_PATHS } from '@ismou-workspace/core-contracts';
import { stubFetch } from '@ismou-workspace/web-kit/testing';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CORE_WEB_PATHS } from '../../../src/app.paths';
import { MEMBER, signedIn } from '../../support/fixtures';
import { renderRoute } from '../../support/render-route';

/** Opens the avatar picker from the profile's large avatar. */
async function openPicker() {
  fireEvent.click(await screen.findByRole('button', { name: 'Change your profile picture' }));
  return screen.findByRole('dialog', { name: 'Profile picture' });
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** Opens an inline field by its label, types `value` and presses Enter. */
async function editField(label: string, value: string) {
  fireEvent.click(await screen.findByRole('button', { name: new RegExp(`^${label}`) }));
  const input = screen.getByLabelText(label);
  fireEvent.change(input, { target: { value } });
  fireEvent.keyDown(input, { key: 'Enter' });
}

describe('ProfilePage', () => {
  it('saves a new name in place', async () => {
    const fetchMock = stubFetch({
      ...signedIn(MEMBER),
      [`PATCH ${CORE_WEB_API_PATHS.currentAccount}`]: () =>
        Response.json({ ...MEMBER, account: { ...MEMBER.account, name: 'Alan M. Turing' } }),
    });
    renderRoute(CORE_WEB_PATHS.profile);

    await editField('Name', 'Alan M. Turing');

    expect(await screen.findByRole('button', { name: /^Name Alan M\. Turing/ })).toBeDefined();
    const update = fetchMock.mock.calls.find(([, init]) => init?.method === 'PATCH');
    expect(update?.[1]?.body).toBe(JSON.stringify({ name: 'Alan M. Turing' }));
  });

  it('validates the email before saving, and shows the API refusal', async () => {
    const fetchMock = stubFetch({
      ...signedIn(MEMBER),
      [`PATCH ${CORE_WEB_API_PATHS.currentAccount}`]: () =>
        Response.json(
          { error: { message: 'An account already uses this email.' } },
          { status: 409 },
        ),
    });
    renderRoute(CORE_WEB_PATHS.profile);

    await editField('Email', 'not an email');
    expect(await screen.findByText('Enter a valid email address.')).toBeDefined();
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'PATCH')).toBe(false);

    const input = screen.getByLabelText('Email');
    fireEvent.change(input, { target: { value: 'ada@example.com' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(await screen.findByText('An account already uses this email.')).toBeDefined();
  });

  it('uploads a photo, shown at once on the profile and in the account menu', async () => {
    const url = 'http://core.test/files/5a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
    const fetchMock = stubFetch({
      ...signedIn(MEMBER),
      [`PUT ${CORE_WEB_API_PATHS.currentAccountAvatarPhoto}`]: () =>
        Response.json({
          ...MEMBER,
          account: {
            ...MEMBER.account,
            avatar: { kind: 'file', fileId: '5a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d', url },
          },
        }),
    });
    renderRoute(CORE_WEB_PATHS.profile);

    const photo = new File(['png bytes'], 'me.png', { type: 'image/png' });
    const picker = await openPicker();
    fireEvent.change(within(picker).getByLabelText('Photo'), { target: { files: [photo] } });
    fireEvent.click(await within(picker).findByRole('button', { name: 'Save' }));

    // The profile's large avatar and the account menu's button.
    await waitFor(() => expect(document.querySelectorAll(`img[src="${url}"]`)).toHaveLength(2));
    const upload = fetchMock.mock.calls.find(([, init]) => init?.method === 'PUT');
    const body = upload?.[1]?.body;
    expect(body instanceof FormData && body.get('file')).toBe(photo);
  });

  it('refuses files that are not accepted images before sending them', async () => {
    const fetchMock = stubFetch(signedIn(MEMBER));
    renderRoute(CORE_WEB_PATHS.profile);

    const text = new File(['hello'], 'notes.txt', { type: 'text/plain' });
    const picker = await openPicker();
    fireEvent.change(within(picker).getByLabelText('Photo'), { target: { files: [text] } });

    expect(await within(picker).findByText(/^Choose a .*image\.$/)).toBeDefined();
    expect(within(picker).getByRole('button', { name: 'Save' }).hasAttribute('disabled')).toBe(
      true,
    );
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'PUT')).toBe(false);
  });

  it('generates a new avatar', async () => {
    const fetchMock = stubFetch({
      ...signedIn(MEMBER),
      [`POST ${CORE_WEB_API_PATHS.currentAccountAvatarRegeneration}`]: () =>
        Response.json({
          ...MEMBER,
          account: {
            ...MEMBER.account,
            avatar: { kind: 'generated', seed: '9f1a4e63-7d5c-4b0a-9e3f-4c5d6e7f8091' },
          },
        }),
    });
    renderRoute(CORE_WEB_PATHS.profile);

    const picker = await openPicker();
    fireEvent.click(within(picker).getByRole('button', { name: 'Generate a face' }));
    fireEvent.click(within(picker).getByRole('button', { name: 'Save' }));

    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(true),
    );
  });
});
