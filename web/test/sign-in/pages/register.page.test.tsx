import {
  CORE_WEB_API_PATHS,
  INVITATION_PARAM,
  type RegistrationPolicy,
} from '@ismou-workspace/core-contracts';
import { navigateToUrl } from '@ismou-workspace/web-kit';
import { type StubbedRoutes, stubFetch } from '@ismou-workspace/web-kit/testing';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CORE_WEB_PATHS } from '../../../src/app.paths';
import { ADMINISTRATOR } from '../../support/fixtures';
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

const TOKEN = 'a'.repeat(43);
const PASSWORD = 'correct horse battery staple';

/** The registration policy the API answers, and an account created on any registration. */
function api(policy: RegistrationPolicy): StubbedRoutes {
  return {
    [`GET ${CORE_WEB_API_PATHS.registrationPolicy}`]: () => Response.json(policy),
    [`POST ${CORE_WEB_API_PATHS.registrations}`]: () =>
      Response.json({ current: ADMINISTRATOR, preferences: { locale: 'en' } }, { status: 201 }),
  };
}

function registrationBody(fetchMock: ReturnType<typeof stubFetch>) {
  const call = fetchMock.mock.calls.find(
    ([url, init]) =>
      init?.method === 'POST' && String(url).endsWith(CORE_WEB_API_PATHS.registrations),
  );
  return JSON.parse(String(call?.[1]?.body ?? '{}')) as Record<string, unknown>;
}

describe('RegisterPage', () => {
  it('sets the platform up with its administrator account', async () => {
    const fetchMock = stubFetch(api({ mode: 'setup', invitation: null }));
    renderRoute(`${CORE_WEB_PATHS.register}?return_to=%2Finteraction%2Fabc`);

    expect(
      await screen.findByRole('heading', { name: 'Welcome to Ismou Workspace' }),
    ).toBeDefined();
    expect(screen.queryByRole('link', { name: 'Sign in' })).toBeNull();
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Ada Lovelace' } });
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'ada@example.com' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: PASSWORD } });
    fireEvent.click(screen.getByRole('button', { name: 'Create the administrator account' }));

    await waitFor(() => expect(navigateToUrl).toHaveBeenCalledWith('/interaction/abc'));
    expect(registrationBody(fetchMock)).toEqual({
      name: 'Ada Lovelace',
      email: 'ada@example.com',
      password: PASSWORD,
    });
  });

  it('tells visitors without an invitation that sign-up is closed', async () => {
    stubFetch(api({ mode: 'invitation', invitation: null }));
    renderRoute(CORE_WEB_PATHS.register);

    expect(await screen.findByText('Sign-up is by invitation only')).toBeDefined();
    expect(screen.queryByLabelText('Password')).toBeNull();
    expect(screen.getByRole('link', { name: 'Sign in' })).toBeDefined();
  });

  it('says when an invitation no longer works', async () => {
    stubFetch(api({ mode: 'invitation', invitation: null }));
    renderRoute(`${CORE_WEB_PATHS.register}?${INVITATION_PARAM}=${TOKEN}`);

    expect(await screen.findByText('This invitation no longer works')).toBeDefined();
    expect(screen.queryByLabelText('Password')).toBeNull();
  });

  it('signs up with an invitation, for its address only', async () => {
    const fetchMock = stubFetch(
      api({ mode: 'invitation', invitation: { email: 'grace@example.com' } }),
    );
    renderRoute(`${CORE_WEB_PATHS.register}?${INVITATION_PARAM}=${TOKEN}&return_to=%2Fdone`);

    expect(await screen.findByText('You were invited to join this workspace.')).toBeDefined();
    const email = screen.getByLabelText('Email') as HTMLInputElement;
    expect(email.value).toBe('grace@example.com');
    expect(email.readOnly).toBe(true);
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Grace Hopper' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: PASSWORD } });
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));

    await waitFor(() => expect(navigateToUrl).toHaveBeenCalledWith('/done'));
    expect(registrationBody(fetchMock)).toEqual({
      name: 'Grace Hopper',
      email: 'grace@example.com',
      password: PASSWORD,
      invitation: TOKEN,
    });
  });

  it('lets anyone sign up while sign-up is open', async () => {
    const fetchMock = stubFetch(api({ mode: 'open', invitation: null }));
    renderRoute(`${CORE_WEB_PATHS.register}?return_to=%2Fdone`);

    fireEvent.change(await screen.findByLabelText('Name'), { target: { value: 'Linus' } });
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'linus@example.com' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: PASSWORD } });
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));

    await waitFor(() => expect(navigateToUrl).toHaveBeenCalledWith('/done'));
    expect(registrationBody(fetchMock)).not.toHaveProperty('invitation');
  });
});
