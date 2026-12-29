import { DEFAULT_PREFERENCES } from '@ismou-workspace/contracts';
import { CORE_WEB_API_PATHS } from '@ismou-workspace/core-contracts';
import { stubFetch } from '@ismou-workspace/web-kit/testing';
import { cleanup, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CORE_WEB_PATHS } from '../../../src/app.paths';
import { ADMINISTRATOR, MEMBER, signedIn } from '../../support/fixtures';
import { renderRoute } from '../../support/render-route';
import { policy, press, SIGNED_OUT, type } from '../../support/sign-in';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const TOKEN = 'abcdefghijklmnopqrstuvwxyz';
const INVITED = `${CORE_WEB_PATHS.register}?invitation=${TOKEN}`;

const created = (current = MEMBER) => ({
  [`POST ${CORE_WEB_API_PATHS.registrations}`]: () =>
    Response.json({ current, preferences: DEFAULT_PREFERENCES }, { status: 201 }),
});

/** Signed out until an account is created, then as the pages after it find it. */
const afterwards = (current = MEMBER) => ({ ...signedIn(current), ...SIGNED_OUT });

function fill(password = 'correct horse battery', name = 'Name') {
  type(name, 'Alan Turing');
  type('Email', 'alan@example.com');
  type('Password', password);
}

describe('RegisterPage', () => {
  it('sets the server up with its first account, then goes on to Artemis', async () => {
    stubFetch({ ...afterwards(ADMINISTRATOR), ...policy('setup'), ...created(ADMINISTRATOR) });
    const router = renderRoute(CORE_WEB_PATHS.register);
    await screen.findByText('Welcome to Ismou');
    expect(
      screen.getByText('Create the first account. It will be the administrator of this server.'),
    ).toBeDefined();

    // The first step's first field is the first name, and its bar shows the first of three steps.
    expect(screen.getByRole('img', { name: 'Step 1 of 3' })).toBeDefined();
    fill('correct horse battery', 'First name');
    press('Continue');

    await waitFor(() => expect(router.state.location.pathname).toBe(CORE_WEB_PATHS.setupArtemis));
  });

  it('asks for a name, an address and a long enough password', async () => {
    stubFetch(policy('open'));
    renderRoute(CORE_WEB_PATHS.register);
    await screen.findByText('You just need a name, an email address and a password.');

    press('Create your account');
    expect(screen.getByText('Enter your name')).toBeDefined();
    expect(screen.getByText('Enter your email address')).toBeDefined();

    fill('short');
    press('Create your account');
    expect(
      screen.getByText('Use at least 10 characters. A short sentence works well'),
    ).toBeDefined();
    expect(screen.getByRole('link', { name: 'I already have an account' })).toBeDefined();
  });

  it('says the account is ready once an open sign-up created it', async () => {
    stubFetch({ ...afterwards(), ...policy('open'), ...created() });
    const router = renderRoute(CORE_WEB_PATHS.register);
    await screen.findByText('You just need a name, an email address and a password.');

    fill();
    press('Create your account');

    await waitFor(() => expect(router.state.location.pathname).toBe(CORE_WEB_PATHS.home));
    expect(await screen.findByText('Your account is ready')).toBeDefined();
  });

  it('welcomes someone invited, their address fixed', async () => {
    const fetchMock = stubFetch({
      ...afterwards(),
      ...policy('invitation', { email: 'alan@example.com', name: 'Alan', invitedBy: 'Ada' }),
      ...created(),
    });
    renderRoute(INVITED);
    await screen.findByText('Welcome, Alan');
    expect(
      screen.getByText('Ada has invited you to Ismou. Choose a password to get started.'),
    ).toBeDefined();
    expect(screen.getByText('This invitation is for this address.')).toBeDefined();
    expect(screen.getByLabelText('Email').hasAttribute('readonly')).toBe(true);
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Alan');

    type('Password', 'correct horse battery');
    press('Create your account');

    expect(await screen.findByText('Welcome to Ismou, Alan Turing')).toBeDefined();
    const post = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST');
    expect(JSON.parse(String(post?.[1]?.body))).toMatchObject({ invitation: TOKEN });
  });

  it('reads well without a name or an inviter', async () => {
    stubFetch(policy('invitation', { email: null, name: null, invitedBy: null }));
    renderRoute(INVITED);

    expect(await screen.findByText('Welcome')).toBeDefined();
    expect(
      screen.getByText('You’re invited to Ismou. Choose a password to get started.'),
    ).toBeDefined();
  });

  it('says an invitation no longer works', async () => {
    stubFetch(policy('invitation', null, true));
    renderRoute(INVITED);

    expect(await screen.findByText('This invitation no longer works')).toBeDefined();
  });

  it('is by invitation only without one, and leads to sign in', async () => {
    stubFetch(policy('invitation'));
    const router = renderRoute(CORE_WEB_PATHS.register);
    await screen.findByText('Sign-up is by invitation only');
    expect(
      screen.getByText('Ask an administrator of this server for an invitation link.'),
    ).toBeDefined();

    press('Sign in');

    await waitFor(() => expect(router.state.location.pathname).toBe(CORE_WEB_PATHS.signIn));
  });
});
