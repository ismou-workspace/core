import { CORE_API_PATHS, type LauncherEntry } from '@ismou-workspace/contracts';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CAPABILITIES } from '../../../support/answer';
import { LAUNCHER } from '../../../support/fixtures';
import { answer, conversation, MAIN, renderThread, stubUploads } from '../../../support/thread';

const TURNS = `POST /api/artemis/conversations/${MAIN}/turns`;

/** A server refusing every turn, keeping what was asked. */
function refusing() {
  const asked: unknown[] = [];
  return {
    asked,
    routes: {
      [TURNS]: ({ init }: { init?: RequestInit }) => {
        asked.push(JSON.parse(String(init?.body)));
        return new Response(null, { status: 500 });
      },
    },
  };
}

const field = () => screen.findByRole('textbox', { name: 'Message Artemis' });

const write = (element: HTMLElement, value: string) =>
  fireEvent.change(element, { target: { value } });

/** The page once its conversation is read. */
async function ready(routes = {}) {
  const rendered = renderThread(routes);
  const input = await field();
  await waitFor(() =>
    expect(rendered.fetched.mock.calls.join()).toContain('/api/artemis/conversations/main'),
  );
  return { ...rendered, input };
}

const transfer = (picked: File) => ({
  files: [picked],
  types: ['Files'],
  items: [{ kind: 'file', type: picked.type, getAsFile: () => picked }],
});

const file = (name: string, size = 4) => {
  const picked = new File(['text'], name, { type: 'text/plain' });
  Object.defineProperty(picked, 'size', { value: size });
  return picked;
};

const uploaded = (name: string, more: object | false) => ({
  id: name,
  name,
  contentType: 'text/plain',
  size: 4,
  origin: 'person',
  ...more,
});

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('the composer', () => {
  it('sends with Enter, and gives the text back when refused', async () => {
    const { asked, routes } = refusing();
    const { input } = await ready(routes);

    write(input, '  Hello  ');
    fireEvent.keyDown(input, { key: 'Enter' });

    await waitFor(() => expect(asked).toHaveLength(1));
    expect(asked[0]).toMatchObject({ kind: 'message', text: 'Hello' });
    await screen.findByText('Message not sent. Your text is still here');
    expect((input as HTMLTextAreaElement).value).toBe('  Hello  ');
  });

  it('keeps a draft per conversation', async () => {
    write((await ready()).input, 'Half a thought');
    cleanup();

    renderThread();
    expect(((await field()) as HTMLTextAreaElement).value).toBe('Half a thought');
    cleanup();

    renderThread({}, '/conversations/new');
    expect(((await field()) as HTMLTextAreaElement).value).toBe('');
  });

  it('becomes a stop while she answers, until something is written', async () => {
    const stopped = vi.fn(() => new Response(null, { status: 500 }));
    const { input } = await ready({
      'GET /api/artemis/conversations/main': () =>
        Response.json(conversation([answer([], { status: 'running' })], { running: true })),
      [`GET /api/artemis/conversations/${MAIN}/turn`]: () =>
        // An answer that goes on: the stream stays open.
        new Response(new ReadableStream(), { headers: { 'content-type': 'text/event-stream' } }),
      [`DELETE /api/artemis/conversations/${MAIN}/turn`]: stopped,
    });
    const stop = await screen.findByRole('button', { name: 'Stop' });

    write(input, 'And also');
    expect(Boolean(screen.queryByRole('button', { name: 'Stop' }))).toBe(false);
    expect(input.isConnected).toBe(true);
    write(input, '');
    fireEvent.click(stop.isConnected ? stop : screen.getByRole('button', { name: 'Stop' }));

    expect(await screen.findByText('Artemis could not be stopped')).toBeDefined();
  });

  it('writes what is typed anywhere, and opens the search on Ctrl K', async () => {
    const { input } = await ready();
    input.blur();

    fireEvent.keyDown(document.body, { key: 'a' });
    expect(document.activeElement).toBe(input);

    input.blur();
    fireEvent.keyDown(document.body, { key: 'k', ctrlKey: true });
    expect(await screen.findByRole('searchbox', { name: 'Search' })).toBeDefined();
  });

  it('uploads what is pasted or dropped, and sends it', async () => {
    const { asked, routes } = refusing();
    const names = ['notes.txt', 'plan.pdf'];
    const { input } = await ready({
      ...routes,
    });

    stubUploads(() => {
      const name = names.shift() ?? '';
      return uploaded(name, name === 'plan.pdf' && { closed: true });
    });

    fireEvent.paste(input, { clipboardData: transfer(file('notes.txt')) });
    expect(await screen.findByText('notes.txt')).toBeDefined();
    fireEvent.drop(input, { dataTransfer: transfer(file('plan.pdf')) });
    expect(await screen.findByText('plan.pdf')).toBeDefined();
    expect(
      await screen.findByText('She can’t open this file, but she can save it to an app'),
    ).toBeDefined();

    const send = screen.getByRole('button', { name: 'Send' }) as HTMLButtonElement;
    await waitFor(() => expect(send.disabled).toBe(false));
    fireEvent.click(send);
    await waitFor(() => expect(asked).toHaveLength(1));
    expect(asked[0]).toMatchObject({ fileIds: ['notes.txt', 'plan.pdf'] });
  });

  it('refuses a file over 25 MB', async () => {
    const { input } = await ready();

    fireEvent.paste(input, { clipboardData: transfer(file('film.mov', 30 * 1024 * 1024)) });

    expect(await screen.findByText('“film.mov” is larger than 25 MB')).toBeDefined();
  });

  it('says "Apps" on her composer, not her own name', async () => {
    const artemis: LauncherEntry = {
      id: 'artemis',
      kind: 'app',
      name: 'Artemis',
      // This page's own origin: the app is current.
      url: `${window.location.origin}/`,
      iconUrl: 'http://core.test/brand/artemis.svg',
      tint: 'pink',
      goKey: 'a',
      hasSettings: true,
    };
    renderThread({
      [`GET ${CORE_API_PATHS.launcher}`]: () =>
        Response.json({ ...LAUNCHER, entries: [artemis, ...LAUNCHER.entries] }),
    });

    const launcher = await screen.findByRole('button', { name: 'Choose an app' });
    expect(launcher.textContent).toContain('Apps');
  });

  it('is a search field while she sleeps', async () => {
    renderThread({
      'GET /api/artemis/capabilities': () => Response.json({ ...CAPABILITIES, asleep: 'provider' }),
    });
    const input = await screen.findByRole('textbox', {
      name: 'Artemis is offline. You can still search',
    });
    // "+" stays, as the preview has it: files are refused with the reason, not hidden.
    expect(screen.getByRole('button', { name: 'Attach' })).toBeDefined();

    write(input, 'trip');
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(await screen.findByText(/my AI provider isn’t responding/)).toBeDefined();
  });
});
