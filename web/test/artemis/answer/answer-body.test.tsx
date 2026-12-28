import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AnswerBody } from '../../../src/artemis/answer/answer-body';
import { CARD, message, renderAnswer } from '../../support/answer';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const text = (value: string) => ({ type: 'text' as const, text: value });
const body = (value: ReturnType<typeof message>, onChoose?: (choice: string) => void) => (
  <AnswerBody message={value} conversationId="c1" onChoose={onChoose} />
);
const cards = { 'POST /api/artemis/cards': () => Response.json({ cards: [CARD] }) };

describe('an answer', () => {
  it('draws a thing on its own line as its card, one in a sentence as a pill', async () => {
    renderAnswer(
      body(
        message([
          { type: 'data-card', id: CARD.ref, data: CARD },
          text(`[Vet](thing:${CARD.ref})\n\nSee [the vet](thing:${CARD.ref}) on Friday.`),
        ]),
      ),
      cards,
    );

    expect(await screen.findByRole('button', { name: 'Vet' })).toBeDefined();
    expect(screen.getByRole('link', { name: /the vet/ }).getAttribute('href')).toBe(CARD.url);
  });

  it('shows the site a sentence comes from, without the model’s parentheses', async () => {
    renderAnswer(
      body(
        message([
          text('It rains ([weather](https://meteo.test/today)).'),
          { type: 'source-url', sourceId: 's', url: 'https://meteo.test/today' },
        ]),
      ),
    );

    const pill = (await screen.findAllByRole('link', { name: /meteo\.test/ }))[0];
    expect(pill?.getAttribute('href')).toBe('https://meteo.test/today');
    expect(document.body.textContent).not.toContain('(');
  });

  it('never loads a picture of another site', () => {
    renderAnswer(body(message([text('Look ![cat](https://spy.test/cat.png) here.')])));

    expect(document.querySelector('img[src^="https://spy.test"]')).toBeNull();
  });

  it('waits for a block being written, and drops one never closed', async () => {
    renderAnswer(body(message([text('```chart\n{"label":')], 'running')));
    expect(await screen.findByText('Drawing the chart')).toBeDefined();
    cleanup();

    renderAnswer(body(message([text('Here.\n\n```chart\n{"label":')], 'stopped')));
    expect(await screen.findByText('Here.')).toBeDefined();
    expect(screen.queryByText('Drawing the chart')).toBeNull();
    expect(document.body.textContent).not.toContain('label');
  });

  it('shows a block that does not read as its source', async () => {
    renderAnswer(body(message([text('```chart\nnot json\n```')])));

    expect(await screen.findByText('not json')).toBeDefined();
  });

  it('lists a file it made, with its download', async () => {
    renderAnswer(
      body(
        message([
          {
            type: 'data-file',
            data: {
              path: '/home/user/report.pdf',
              file: {
                id: 'f1',
                name: 'report.pdf',
                contentType: 'application/pdf',
                size: 10,
                origin: 'assistant',
              },
            },
          },
          text('[The report](sandbox:/home/user/report.pdf)'),
        ]),
      ),
    );

    const download = await screen.findByRole('link', { name: 'Download' });
    expect(download.getAttribute('download')).toBe('report.pdf');
  });

  it('offers her choices under the answer, and sends the one pressed', async () => {
    const chosen = vi.fn();
    renderAnswer(
      body(message([text('When?\n\n```choices\n{"choices":["Tonight"]}\n```')]), chosen),
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Tonight' }));
    expect(chosen).toHaveBeenCalledWith('Tonight');
  });
});
