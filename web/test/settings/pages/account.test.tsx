import { CORE_SETTINGS_PATHS, type SettingsPage } from '@ismou-workspace/contracts';
import { CORE_WEB_API_PATHS, NOTIFICATION_WEB_PATHS } from '@ismou-workspace/core-contracts';
import { type StubbedRoutes, stubFetch } from '@ismou-workspace/web-kit/testing';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MEMBER, signedIn } from '../../support/fixtures';
import { renderRoute } from '../../support/render-route';
import { json, page, section, sent } from '../../support/settings';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const PAGES = '/api/settings/core/account/pages';

const notifications = {
  kind: 'choice',
  id: 'notifications',
  label: 'Notifications',
  value: 'none',
  options: [
    { value: 'important', label: 'Important' },
    { value: 'all', label: 'All' },
    { value: 'none', label: 'None' },
  ],
};

function show(routes: StubbedRoutes = {}, path = '/settings', answer?: SettingsPage) {
  const main = answer ?? page(section(notifications));
  const fetch = stubFetch({
    ...signedIn(MEMBER),
    [`GET ${CORE_SETTINGS_PATHS.index}`]: () => json({ apps: [] }),
    [`GET ${PAGES}/main`]: () => json(main),
    [`PATCH ${PAGES}/main`]: () => json(main),
    ...routes,
  });
  return { router: renderRoute(path), fetch };
}

/** A browser answering `permission` when asked about notifications. */
function browser(permission: NotificationPermission, held: NotificationPermission = 'default') {
  const requestPermission = vi.fn(async () => permission);
  vi.stubGlobal('Notification', { permission: held, requestPermission });
  const subscribe = vi.fn(async () => ({
    toJSON: () => ({ endpoint: 'https://push.test/1', keys: { p256dh: 'p', auth: 'a' } }),
  }));
  const register = vi.fn(async () => ({
    active: {},
    pushManager: { subscribe, getSubscription: async () => null },
  }));
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: { register },
  });
  return { requestPermission, subscribe, register };
}

const pushRoutes: StubbedRoutes = {
  [`GET ${NOTIFICATION_WEB_PATHS.key}`]: () => json({ key: 'server-key' }),
  [`PUT ${NOTIFICATION_WEB_PATHS.subscription}`]: () => new Response(null, { status: 204 }),
};

const called = (fetch: ReturnType<typeof stubFetch>, method: string) =>
  fetch.mock.calls.some(([, init]) => init?.method === method);

const pick = async (name: string) => fireEvent.click(await screen.findByRole('button', { name }));

describe('the account page', () => {
  it('heads the settings with who is signed in, name and email shown once', async () => {
    show();
    expect(await screen.findByText(MEMBER.account.name)).toBeDefined();
    expect(screen.getAllByText(MEMBER.account.name)).toHaveLength(1);
    expect(screen.getAllByText(MEMBER.account.email)).toHaveLength(1);
  });

  it('saves a name edited where it is shown', async () => {
    const saved = vi.fn();
    show({
      [`PATCH ${CORE_WEB_API_PATHS.currentAccount}`]: (request) => {
        saved(sent(request));
        return json({ ...MEMBER, account: { ...MEMBER.account, name: 'Ada King' } });
      },
    });
    fireEvent.click(await screen.findByText(MEMBER.account.name));
    const input = screen.getByRole('textbox', { name: 'Name' });
    fireEvent.change(input, { target: { value: 'Ada King' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    await waitFor(() => expect(saved).toHaveBeenCalledWith({ name: 'Ada King' }));
    expect(await screen.findByText('Ada King')).toBeDefined();
  });

  it('says under the email field that another account uses it', async () => {
    show({
      [`PATCH ${CORE_WEB_API_PATHS.currentAccount}`]: () =>
        json({ error: { message: 'An account already uses this email.' } }, { status: 409 }),
    });
    fireEvent.click(await screen.findByText(MEMBER.account.email));
    const input = screen.getByRole('textbox', { name: 'Email' });
    fireEvent.change(input, { target: { value: 'grace@example.com' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(await screen.findByText('Another account uses this address')).toBeDefined();
  });

  it('uploads a photo, draws another face and takes the photo away', async () => {
    const withPhoto = {
      ...MEMBER,
      account: {
        ...MEMBER.account,
        avatar: { kind: 'file', url: 'http://core.test/me.png', fileId: MEMBER.account.id },
      },
    };
    const drawn = vi.fn();
    show({
      [`PUT ${CORE_WEB_API_PATHS.currentAccountAvatarPhoto}`]: () => json(withPhoto),
      [`POST ${CORE_WEB_API_PATHS.currentAccountAvatarRegeneration}`]: (request) => {
        drawn(sent(request));
        return json(MEMBER);
      },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Change photo' }));

    const input = document.querySelector<HTMLInputElement>('dialog input[type="file"]');
    fireEvent.change(input as HTMLInputElement, {
      target: { files: [new File(['x'], 'me.png', { type: 'image/png' })] },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Remove' })).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Generate a pattern' }));
    await waitFor(() => expect(drawn).toHaveBeenCalledTimes(2));
    expect(drawn).toHaveBeenCalledWith({ seed: MEMBER.account.id });
  });

  it('says a refused file is no photo', async () => {
    show({
      [`PUT ${CORE_WEB_API_PATHS.currentAccountAvatarPhoto}`]: () =>
        json({ error: { message: 'Nope' } }, { status: 415 }),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Change photo' }));
    const input = document.querySelector<HTMLInputElement>('dialog input[type="file"]');
    fireEvent.change(input as HTMLInputElement, {
      target: { files: [new File(['x'], 'me.png', { type: 'image/png' })] },
    });
    expect(await screen.findByText("This file isn't a photo we can use.")).toBeDefined();
  });

  it('asks the browser only once a level is picked, then subscribes', async () => {
    const { requestPermission, register, subscribe } = browser('granted');
    const { fetch } = show(pushRoutes);
    await screen.findByRole('button', { name: 'All' });
    expect(requestPermission).not.toHaveBeenCalled();

    await pick('All');

    expect(requestPermission).toHaveBeenCalled();
    await waitFor(() => expect(called(fetch, 'PUT')).toBe(true));
    expect(register).toHaveBeenCalledWith('/push/worker.js');
    expect(subscribe).toHaveBeenCalledWith({
      userVisibleOnly: true,
      applicationServerKey: 'server-key',
    });
  });

  it('keeps the choice of a browser that refuses, and says so', async () => {
    const { register } = browser('denied');
    const { fetch } = show(pushRoutes);
    await pick('Important');
    await waitFor(() => expect(called(fetch, 'PATCH')).toBe(true));
    expect(register).not.toHaveBeenCalled();
  });

  it('warns when the browser blocks what is chosen', async () => {
    browser('denied', 'denied');
    show();
    expect(await screen.findByText(/This browser blocks notifications/)).toBeDefined();
  });

  it('draws the devices page under it', async () => {
    show(
      { [`GET ${PAGES}/devices`]: () => json({ title: 'Devices', blocks: [] }) },
      '/settings/account/devices',
    );
    expect(await screen.findByRole('heading', { name: 'Devices' })).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Change photo' })).toBeNull();
  });
});
