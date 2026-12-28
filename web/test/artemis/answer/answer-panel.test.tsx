import type { ArtemisUIMessage, TurnPage } from '@ismou-workspace/artemis-contracts';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AnswerPanel } from '../../../src/artemis/answer/answer-panel';
import type { AnswerHost, AnswerPanelProps } from '../../../src/shared/answer/answer-props';
import { APPROVAL, CAPABILITIES, CARD, message, renderAnswer } from '../../support/answer';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const MAIN = '7a1b9c2d-3e4f-4a5b-8c6d-7e8f9a0b1c2d';
const PATH = `/api/artemis/conversations/${MAIN}`;
const conversation = (messages: ArtemisUIMessage[]) =>
  Response.json({
    id: MAIN,
    title: null,
    isMain: true,
    updatedAt: '2026-12-28T10:00:00Z',
    running: false,
    unread: false,
    messages,
    before: null,
    after: null,
  });

const sse = (chunks: object[], open = false) =>
  new Response(
    new ReadableStream<Uint8Array>({
      start: (controller) => {
        for (const chunk of chunks) {
          controller.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(chunk)}\n\n`));
        }
        if (open) return;
        controller.enqueue(new TextEncoder().encode('data: [DONE]\n\n'));
        controller.close();
      },
    }),
    { headers: { 'content-type': 'text/event-stream' } },
  );

/** The routes of a question whose answer ends as `answer`. */
function answering(answer: ArtemisUIMessage) {
  const asked: unknown[] = [];
  return {
    asked,
    routes: {
      'GET /api/artemis/conversations/main': () => conversation([]),
      'GET /api/artemis/conversations': () => Response.json([]),
      [`GET ${PATH}`]: () => conversation([answer]),
      [`POST ${PATH}/turns`]: ({ init }: { init?: RequestInit | undefined }) => {
        asked.push(JSON.parse(String(init?.body)));
        return sse([
          { type: 'start', messageId: 'answer', messageMetadata: answer.metadata },
          { type: 'finish' },
        ]);
      },
    },
  };
}

const PAGE: TurnPage = {
  pageId: 'page-0001',
  host: { appId: 'drive', name: 'Drive', url: 'http://drive.test/' },
  context: { title: 'Files', entities: [], actions: [], commands: [], localSearch: false },
};

const panel = (props: Partial<AnswerPanelProps> = {}) => (
  <AnswerPanel
    page={undefined}
    question={undefined}
    host={undefined}
    onNavigate={() => {}}
    onContinue={() => {}}
    {...props}
  />
);

const ask = { text: 'When is the vet?', attach: [] };

describe('the answer panel', () => {
  it('offers ready questions before one is asked', async () => {
    renderAnswer(panel(), {
      'GET /api/artemis/entity-types': () => Response.json({ types: [] }),
    });

    expect(await screen.findByText('How can I help? For example:')).toBeDefined();
  });

  it('names what was picked, counting past three', async () => {
    const entities = ['a', 'b', 'c', 'd', 'e'].map((id) => ({
      type: 'drive.file',
      providerId: 'drive',
      ownerId: 'me',
      id,
      via: null,
      title: `File ${id}`,
      selected: true,
    }));
    renderAnswer(panel({ page: { ...PAGE, context: { ...PAGE.context, entities } } }));

    expect(await screen.findByText('File c')).toBeDefined();
    expect(screen.getByText('+2 more')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Summarise' })).toBeDefined();
  });

  it('is looking until the answer comes, and can be stopped', async () => {
    const { routes } = answering(message([]));
    const stopped = vi.fn(() => new Response(null, { status: 204 }));
    renderAnswer(panel({ question: ask }), {
      ...routes,
      [`POST ${PATH}/turns`]: () =>
        sse(
          [
            {
              type: 'start',
              messageId: 'answer',
              messageMetadata: message([], 'running').metadata,
            },
          ],
          true,
        ),
      [`DELETE ${PATH}/turn`]: stopped,
    });

    expect(await screen.findByText('Looking…')).toBeDefined();
    fireEvent.click(await screen.findByRole('button', { name: 'Stop' }));
    await waitFor(() => expect(stopped).toHaveBeenCalled());
  });

  it('shows the answer with its card, an approval and a trace, and goes on in Artemis', async () => {
    const answer = message([
      { type: 'data-card', id: CARD.ref, data: CARD },
      { type: 'text', text: `[Vet](thing:${CARD.ref})` },
      {
        type: 'data-wait',
        id: 'wait-1',
        data: { wait: APPROVAL, open: false, outcome: 'allowed' },
      },
      {
        type: 'data-trace',
        id: 'call-1',
        data: {
          toolUseId: 'call-1',
          appId: 'calendar',
          text: 'Moved “Vet”',
          effect: 'change',
          ref: CARD.ref,
          url: null,
          undo: 'none',
        },
      },
    ]);
    const onContinue = vi.fn();
    renderAnswer(panel({ question: ask, onContinue }), {
      ...answering(answer).routes,
      'POST /api/artemis/cards': () => Response.json({ cards: [CARD] }),
    });

    expect(await screen.findByRole('button', { name: 'Vet' })).toBeDefined();
    expect(screen.getByText('Allowed')).toBeDefined();
    expect(screen.getByText('Moved “Vet”')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Continue in Artemis' }));
    expect(onContinue).toHaveBeenCalledWith(MAIN);
  });

  it.each([
    ['stopped', 'Stopped.', 'Ask again'],
    ['failed', 'My AI provider didn’t respond in time.', 'Try again'],
  ] as const)('says an answer %s, and asks it again', async (status, words, action) => {
    const { routes, asked } = answering(message([{ type: 'text', text: 'Part' }], status));
    renderAnswer(panel({ question: ask }), routes);

    expect(await screen.findByText(words)).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: action }));
    await waitFor(() => expect(asked).toHaveLength(2));
    expect(asked[1]).toEqual({ kind: 'retry', messageId: 'answer' });
  });

  it('asks to sign in when the session ended', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    renderAnswer(panel({ question: ask }), {
      'GET /api/artemis/conversations/main': () => new Response(null, { status: 401 }),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Sign in' }));
    expect(screen.getByText('Sign in to talk to me.')).toBeDefined();
    // Blocked, the window becomes a tab.
    expect(open).toHaveBeenLastCalledWith(expect.stringContaining('/sign-in'), '_blank');
  });

  it('searches instead of asking while asleep', async () => {
    renderAnswer(panel({ question: ask }), {
      'GET /api/artemis/capabilities': () => Response.json({ ...CAPABILITIES, asleep: 'provider' }),
      'GET /api/search': () => new Response(''),
    });

    expect(await screen.findByText(/my AI provider isn’t responding/)).toBeDefined();
  });

  describe('over a page that searches itself', () => {
    const page = { ...PAGE, context: { ...PAGE.context, localSearch: true } };
    const hostOf = (locked: boolean, results: object[]) =>
      ({
        searchLocally: async () => ({ locked, results }),
        runCommand: vi.fn(),
      }) as unknown as AnswerHost;

    it('shows what the page found, and sends nothing until asked to', async () => {
      const { routes, asked } = answering(message([{ type: 'text', text: 'Sure' }]));
      const host = hostOf(false, [{ title: 'Bank', subtitle: null, icon: 'key', path: '/bank' }]);
      const navigate = vi.fn();
      renderAnswer(panel({ page, question: ask, host, onNavigate: navigate }), routes);

      expect(await screen.findByText(/Drive found “Bank” on this device/)).toBeDefined();
      expect(asked).toEqual([]);
      fireEvent.click(screen.getByRole('button', { name: 'Open' }));
      expect(navigate).toHaveBeenCalledWith('http://drive.test/bank');
      fireEvent.click(screen.getByRole('button', { name: 'Ask Artemis anyway' }));
      await waitFor(() => expect(asked).toHaveLength(1));
      expect(asked[0]).not.toHaveProperty('page');
    });

    it('says the page is locked', async () => {
      renderAnswer(panel({ page, question: ask, host: hostOf(true, []) }));

      expect(await screen.findByText(/Drive is locked/)).toBeDefined();
      expect(screen.getByRole('button', { name: 'Unlock Drive' })).toBeDefined();
    });
  });
});
