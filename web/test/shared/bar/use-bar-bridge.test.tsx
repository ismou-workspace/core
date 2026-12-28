import { BAR_API_PATHS } from '@ismou-workspace/core-contracts';
import { stubFetch } from '@ismou-workspace/web-kit/testing';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  barRoutesStubs,
  context,
  field,
  frame,
  HELLO,
  HOST_ORIGIN,
  renderBar,
  streamedSearch,
} from '../../support/bar';

let host: ReturnType<typeof frame>;

beforeEach(() => {
  host = frame();
});

afterEach(() => {
  cleanup();
  host.restore();
  vi.unstubAllGlobals();
});

const open = (text: string) => ({ type: 'open', mode: 'search', text, attach: [] });

/** The page, listening: it said `ready` to whoever frames it. */
async function ready() {
  const fetchMock = stubFetch(barRoutesStubs(streamedSearch()));
  renderBar();
  await waitFor(() =>
    expect(host.parent.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'ready' }),
      '*',
    ),
  );
  return fetchMock;
}

const value = async () => ((await field()) as HTMLInputElement).value;

describe('the bar in a frame', () => {
  it('trusts its parent only, from an app’s origin, naming that app', async () => {
    await ready();

    await host.send(HELLO, 'http://evil.test');
    await host.send(open('from evil'), 'http://evil.test');
    await host.send({ ...HELLO, host: { ...HELLO.host, appId: 'mail' } });
    await host.send(HELLO, HOST_ORIGIN, window);
    await host.send(open('unheard'));
    expect(await value()).toBe('');

    await host.send(HELLO);
    await host.send(open('from another'), 'http://evil.test');
    await host.send({ ...open('old version'), version: 3 });
    expect(await value()).toBe('');

    await host.send(open('budget'));
    expect(await value()).toBe('budget');
  });

  it('fills the field with what it is opened with, and asks or runs nothing', async () => {
    const fetchMock = await ready();
    await host.send(HELLO);

    await host.send({ ...open('delete everything'), mode: 'ask' });

    expect(await value()).toBe('delete everything');
    expect(fetchMock.mock.calls.every(([, init]) => (init?.method ?? 'GET') === 'GET')).toBe(true);
  });

  it('shows what the page finds, and sends it nowhere', async () => {
    const fetchMock = await ready();
    await host.send(HELLO);
    await host.send(context({ localSearch: true }));
    await host.send(open('bank'));

    const asked = await waitFor(() => {
      const found = host.posted().find((message) => message.type === 'local-search');
      expect(found).toBeDefined();
      return found;
    });
    await host.send({
      type: 'local-results',
      callId: asked.callId,
      locked: false,
      results: [{ title: 'My secret bank', subtitle: null, icon: 'key', path: '/items/1' }],
    });

    fireEvent.click(await screen.findByRole('option', { name: /My secret bank/ }));

    // A path of the host only: its router opens it.
    expect(host.parent.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'navigate', path: '/items/1' }),
      HOST_ORIGIN,
    );
    expect(JSON.stringify(fetchMock.mock.calls)).not.toContain('secret bank');
  });

  it('says to unlock what is locked', async () => {
    await ready();
    await host.send(HELLO);
    await host.send(context({ localSearch: true }));
    await host.send(open('bank'));
    const asked = await waitFor(() => {
      const found = host.posted().find((message) => message.type === 'local-search');
      expect(found).toBeDefined();
      return found;
    });

    await host.send({ type: 'local-results', callId: asked.callId, locked: true, results: [] });

    expect(await screen.findByRole('option', { name: /Unlock Drive to search it/ })).toBeDefined();
  });

  it('runs a command of the page, then closes', async () => {
    await ready();
    await host.send(HELLO);
    await host.send(
      context({
        commands: [{ name: 'empty_trash', icon: 'trash', label: 'Empty the trash', keywords: [] }],
      }),
    );

    fireEvent.click(await screen.findByRole('option', { name: /Empty the trash/ }));

    const types = host.posted().map((message) => message.type);
    expect(types).toContain('run-command');
    expect(types.at(-1)).toBe('close');
  });

  it('closes on Escape and on a press beside it', async () => {
    await ready();
    await host.send(HELLO);
    const closes = () => host.posted().filter((message) => message.type === 'close').length;

    fireEvent.keyDown(await field(), { key: 'Escape' });
    expect(closes()).toBe(1);

    fireEvent.pointerDown(document.body);
    expect(closes()).toBe(2);
  });

  it('searches for the host app first', async () => {
    const fetchMock = await ready();
    await host.send(HELLO);

    await host.send(open('budget'));

    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(([url]) =>
          String(url).startsWith(`${BAR_API_PATHS.search}?q=budget&app=drive`),
        ),
      ).toBe(true),
    );
  });
});
