import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  answer,
  conversation,
  person,
  preferences,
  renderThread,
  text,
} from '../../../support/thread';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const timed = (from: number, to: number, subject?: string) => ({
  artemis: {
    startedAt: new Date(from).toISOString(),
    endedAt: new Date(to).toISOString(),
    ...(subject && { subject }),
  },
});

const PARTS = [
  { type: 'reasoning', text: 'Let me think', state: 'done', providerMetadata: timed(0, 900) },
  {
    type: 'tool-web_search',
    toolCallId: 's1',
    input: { query: 'vet' },
    providerExecuted: true,
    state: 'output-available',
    output: { output: 'Three results', exitCode: null, sources: [], files: [], error: null },
    callProviderMetadata: timed(900, 900),
    resultProviderMetadata: timed(900, 1200),
  },
  { ...text('Done.'), providerMetadata: timed(1200, 1900) },
];

describe('the steps of an answer', () => {
  it('sums them up under the answer and lists them in a dialog', async () => {
    renderThread({
      'GET /api/artemis/conversations/main': () =>
        Response.json(conversation([person('Q'), answer(PARTS)])),
      'GET /api/artemis/preferences': () => Response.json({ ...preferences, showSteps: true }),
    });

    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Thought for 0.9 s, searched “vet” for 0.3 s, wrote for 0.7 s',
      }),
    );

    expect(await screen.findByRole('dialog')).toBeDefined();
    expect(screen.getByText('Searched “vet”')).toBeDefined();
  });
});
