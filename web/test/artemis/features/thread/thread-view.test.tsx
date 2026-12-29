import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CAPABILITIES } from '../../../support/answer';
import {
  answer,
  conversation,
  MAIN,
  person,
  preferences,
  renderThread,
  SIDE,
  text,
} from '../../../support/thread';

const main = (...messages: Parameters<typeof conversation>[0]) => ({
  'GET /api/artemis/conversations/main': () => Response.json(conversation(messages)),
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('the thread', () => {
  it('shows the messages by day, joined by their side, and what was read', async () => {
    renderThread(
      main(
        person('Hello', { createdAt: '2025-01-02T10:00:00Z' }),
        answer([text('Hi.\n\nHow are you?')], { createdAt: '2025-01-02T10:00:01Z' }),
        person('Fine'),
      ),
    );

    expect(await screen.findByText('Hello')).toBeDefined();
    expect(screen.getByText(/January 2, 2025|2 January 2025/)).toBeDefined();
    expect(screen.getByText('Today')).toBeDefined();
    expect(screen.getByText('How are you?')).toBeDefined();
    expect(screen.getByText('Seen')).toBeDefined();
  });

  it('says it was stopped, or why it failed', async () => {
    renderThread(
      main(
        person('One'),
        answer([text('Half')], { status: 'stopped' }),
        person('Two'),
        answer([], { status: 'failed', error: 'provider' }),
      ),
    );

    expect(await screen.findByText('Stopped')).toBeDefined();
    expect(screen.getByText('I couldn’t answer')).toBeDefined();
    expect(screen.getByText('My AI provider didn’t respond in time.')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeDefined();
  });

  it('puts her reaction on the message, and pages between versions', async () => {
    const react = {
      type: 'tool-react',
      toolCallId: 'r1',
      input: { emoji: '👍' },
      providerExecuted: true,
      state: 'output-available',
      output: { output: null, exitCode: null, sources: [], files: [], error: null },
    };
    const sent = person('Done', { versionIds: ['older', 'p'] });
    const chosen: unknown[] = [];
    renderThread({
      ...main({ ...sent, id: 'p' }, answer([react])),
      [`PUT /api/artemis/conversations/${MAIN}/branch`]: ({ init }) => {
        chosen.push(JSON.parse(String(init?.body)));
        return Response.json(conversation([]));
      },
    });

    expect(await screen.findByRole('img', { name: 'Reaction from Artemis' })).toBeDefined();
    const pager = screen.getByRole('group', { name: 'Versions' });
    fireEvent.click(within(pager).getByRole('button', { name: 'Previous' }));
    await waitFor(() => expect(chosen).toEqual([{ messageId: 'older' }]));
  });

  it('offers questions on a first visit, and sends the one pressed', async () => {
    const asked: unknown[] = [];
    renderThread({
      'GET /api/artemis/capabilities': () => Response.json({ ...CAPABILITIES, webSearch: true }),
      [`POST /api/artemis/conversations/${MAIN}/turns`]: ({ init }) => {
        asked.push(JSON.parse(String(init?.body)));
        return new Response(null, { status: 500 });
      },
    });

    fireEvent.click(await screen.findByRole('button', { name: 'What’s in the news today?' }));
    await waitFor(() => expect(asked).toHaveLength(1));
    expect(asked[0]).toMatchObject({ kind: 'message', parentId: null });
  });

  it('offers no question once one was asked today', async () => {
    renderThread({
      ...main(person('Hi'), answer([text('Hello')])),
      'GET /api/artemis/capabilities': () => Response.json({ ...CAPABILITIES, webSearch: true }),
    });

    await screen.findByText('Hello');
    expect(screen.queryByRole('button', { name: 'What’s in the news today?' })).toBeNull();
  });

  it('explains an empty side conversation', async () => {
    renderThread({}, '/conversations/new');

    expect(await screen.findByText('What would you like to talk about?')).toBeDefined();
  });

  it('stays on screen when a new conversation gets its address', async () => {
    const { router } = renderThread(
      { [`GET /api/artemis/conversations/${SIDE}`]: () => new Response(null, { status: 500 }) },
      '/conversations/new',
    );
    const head = (await screen.findByText('What would you like to talk about?')).closest(
      '[data-page-id]',
    );

    await router.navigate(`/conversations/${SIDE}`);
    await screen.findByText('The conversation could not be loaded');

    expect(head?.isConnected).toBe(true);
  });

  it('says a conversation could not be loaded', async () => {
    renderThread({
      'GET /api/artemis/conversations/main': () => new Response(null, { status: 500 }),
    });

    expect(await screen.findByText('The conversation could not be loaded')).toBeDefined();
  });

  it('goes home from a conversation that no longer exists', async () => {
    const { router } = renderThread(
      { [`GET /api/artemis/conversations/${SIDE}`]: () => new Response(null, { status: 404 }) },
      `/conversations/${SIDE}`,
    );

    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(await screen.findByText('This conversation no longer exists')).toBeDefined();
  });

  it('marks another conversation that has a new answer', async () => {
    renderThread({
      'GET /api/artemis/conversations': () =>
        Response.json([
          {
            id: SIDE,
            title: 'Trip',
            isMain: false,
            updatedAt: '2026-12-28T10:00:00Z',
            running: false,
            unread: true,
          },
        ]),
    });

    expect(await screen.findByTestId('unread')).toBeDefined();
  });

  it('says she is offline and offers no regeneration', async () => {
    renderThread({
      ...main(person('Hi'), answer([], { status: 'failed', error: 'limit' })),
      'GET /api/artemis/capabilities': () => Response.json({ ...CAPABILITIES, asleep: 'limit' }),
      'GET /api/artemis/preferences': () => Response.json(preferences),
    });

    expect(await screen.findByText('Offline')).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });
});

describe('the older messages', () => {
  it('are read when the top of the thread comes into view', async () => {
    let seen: (() => void) | undefined;
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
          seen = () => callback([{ isIntersecting: true }]);
        }
        observe() {}
        disconnect() {}
      },
    );
    const newest = person('Newest');
    renderThread({
      'GET /api/artemis/conversations/main': ({ url }) =>
        Response.json(
          String(url).includes('before=')
            ? conversation([person('Older')])
            : conversation([newest], { before: newest.id }),
        ),
    });

    await screen.findByText('Newest');
    seen?.();

    expect(await screen.findByText('Older')).toBeDefined();
  });

  it('draws what she did over her answer, not under it', async () => {
    renderThread(
      main(
        person('Move it'),
        answer(
          [
            text('Done.'),
            {
              type: 'data-trace',
              id: 'call-1',
              data: {
                toolUseId: 'call-1',
                appId: 'calendar',
                text: 'Moved “Vet”',
                effect: 'change',
                ref: null,
                url: null,
                undo: 'none',
              },
            },
          ],
          { createdAt: '2025-01-02T10:00:01Z' },
        ),
      ),
    );

    const trace = await screen.findByText('Moved “Vet”');
    const bubble = screen.getByText('Done.');
    expect(trace.compareDocumentPosition(bubble) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
