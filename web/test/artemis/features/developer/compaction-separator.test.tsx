import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { COMPACTION } from '../../../support/compaction';
import { ADMINISTRATOR, signedIn } from '../../../support/fixtures';
import {
  answer,
  conversation,
  MAIN,
  person,
  preferences,
  renderThread,
  text,
} from '../../../support/thread';

const reply = answer([text('Compared.')]);

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('developer mode in the thread', () => {
  it('marks the turns summarised and opens their summary, and a message as sent', async () => {
    const asked = person('Compare the engines');
    renderThread({
      ...signedIn(ADMINISTRATOR),
      'GET /api/artemis/preferences': () => Response.json({ ...preferences, developerMode: true }),
      'GET /api/artemis/conversations/main': () => Response.json(conversation([asked, reply])),
      [`GET /api/artemis/conversations/${MAIN}/compaction`]: () =>
        Response.json({
          ...COMPACTION,
          spans: COMPACTION.spans.map((span) => ({ ...span, endMessageId: reply.id })),
        }),
      [`GET /api/artemis/conversations/${MAIN}/messages/${asked.id}/raw`]: () =>
        Response.json({ content: '<user_message>Compare</user_message>' }),
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Turns 1 to 3 summarised' }));
    expect(screen.getByText('The engines were compared.')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Details' }));
    expect(screen.getByText('1 · search')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));

    fireEvent.contextMenu(screen.getByText('Compare the engines'));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Raw message' }));
    expect(await screen.findByText('<user_message>Compare</user_message>')).toBeDefined();
  });
});
