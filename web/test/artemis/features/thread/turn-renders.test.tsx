import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CAPABILITIES } from '../../../support/answer';
import { answer, conversation, MAIN, person, renderThread, text } from '../../../support/thread';

/* A whole turn: what each step draws again. Only the bubble being written is drawn again. */

const draws = vi.hoisted(() => [] as string[]);

vi.mock('@ismou-workspace/ui', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@ismou-workspace/ui')>();
  return {
    ...actual,
    // Counts how often each bubble is drawn: its own function runs once per draw.
    Bubble: (props: Parameters<typeof actual.Bubble>[0]) => {
      draws.push(props.from);
      return <div data-testid={`bubble-${props.from}`}>{props.children}</div>;
    },
  };
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
beforeEach(() => {
  draws.length = 0;
});

function liveStream() {
  let controller: ReadableStreamDefaultController<Uint8Array> | undefined;
  const response = new Response(
    new ReadableStream<Uint8Array>({
      start: (given) => {
        controller = given;
      },
    }),
    { headers: { 'content-type': 'text/event-stream' } },
  );
  const push = (chunk: object) =>
    act(async () => {
      controller?.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(chunk)}\n\n`));
      await new Promise((resolve) => setTimeout(resolve, 40));
    });
  return { response, push };
}

describe('a turn', () => {
  it('shows her typing bubble until the answer shows something', async () => {
    const stream = liveStream();
    renderThread({
      'GET /api/artemis/capabilities': () => Response.json({ ...CAPABILITIES, webSearch: true }),
      [`POST /api/artemis/conversations/${MAIN}/turns`]: () => stream.response,
    });

    fireEvent.click(await screen.findByRole('button', { name: 'What’s in the news today?' }));

    // Sent, and nothing of her answer yet: the typing bubble.
    expect(await screen.findByRole('status', { name: 'Artemis is typing' })).toBeDefined();

    await stream.push({
      type: 'start',
      messageId: 'live',
      messageMetadata: {
        parentId: null,
        versionIds: ['live'],
        createdAt: new Date().toISOString(),
        status: 'running',
      },
    });
    // The answer started, still nothing shown of it: the bubble stays.
    expect(screen.getByRole('status', { name: 'Artemis is typing' })).toBeDefined();

    await stream.push({ type: 'text-start', id: 't' });
    await stream.push({ type: 'text-delta', id: 't', delta: 'First.' });
    await screen.findByText('First.');
    expect(screen.queryByRole('status', { name: 'Artemis is typing' })).toBeNull();
  });

  it('shows what was sent at once, and draws only the bubble being written', async () => {
    const stream = liveStream();
    renderThread({
      'GET /api/artemis/capabilities': () => Response.json({ ...CAPABILITIES, webSearch: true }),
      'GET /api/artemis/conversations/main': () =>
        Response.json(
          conversation([
            person('Old', { createdAt: '2025-01-02T10:00:00Z' }),
            answer([text('Older answer')], { createdAt: '2025-01-02T10:00:01Z' }),
          ]),
        ),
      [`POST /api/artemis/conversations/${MAIN}/turns`]: () => stream.response,
    });

    fireEvent.click(await screen.findByRole('button', { name: 'What’s in the news today?' }));
    expect(
      await screen.findByText('What’s in the news today?', { selector: '[data-testid] *, div' }),
    ).toBeDefined();

    await stream.push({
      type: 'start',
      messageId: 'live',
      messageMetadata: {
        parentId: null,
        versionIds: ['live'],
        createdAt: new Date().toISOString(),
        status: 'running',
      },
    });
    await stream.push({ type: 'text-start', id: 't' });
    await stream.push({ type: 'text-delta', id: 't', delta: 'First.\n\nSec' });
    await waitFor(() => expect(screen.getByText('Sec')).toBeDefined());

    draws.length = 0;
    await stream.push({ type: 'text-delta', id: 't', delta: 'ond' });
    await waitFor(() => expect(screen.getByText('Second')).toBeDefined());
    expect(draws).toEqual(['her']);
  });
});
