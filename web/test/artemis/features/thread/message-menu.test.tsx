import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { answer, conversation, MAIN, person, renderThread, text } from '../../../support/thread';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const main = (...messages: Parameters<typeof conversation>[0]) => ({
  'GET /api/artemis/conversations/main': () => Response.json(conversation(messages)),
});

const menuOf = async (content: string) => {
  fireEvent.contextMenu(await screen.findByText(content));
  return (await screen.findAllByRole('menuitem')).map((item) => item.textContent);
};

describe('the menu of a message', () => {
  it('copies and edits what the person wrote', async () => {
    renderThread(main(person('Mine'), answer([text('Hers')])));

    expect(await menuOf('Mine')).toEqual(['Copy', 'Edit']);
  });

  it('copies, writes again and shows the steps of her answer', async () => {
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    renderThread(main(person('Q'), answer([text('First.\n\nSecond.')])));

    expect(await menuOf('First.')).toEqual(['Copy', 'Copy full answer', 'Regenerate', 'See steps']);
    fireEvent.click(screen.getByRole('menuitem', { name: 'Copy' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('First.'));
    expect(await screen.findByText('Copied')).toBeDefined();
  });

  it('writes an answer again', async () => {
    const asked: unknown[] = [];
    const reply = answer([text('Hers')]);
    renderThread({
      ...main(person('Q'), reply),
      [`POST /api/artemis/conversations/${MAIN}/turns`]: ({ init }) => {
        asked.push(JSON.parse(String(init?.body)));
        return new Response(null, { status: 500 });
      },
    });

    await menuOf('Hers');
    fireEvent.click(screen.getByRole('menuitem', { name: 'Regenerate' }));

    await waitFor(() => expect(asked).toEqual([{ kind: 'retry', messageId: reply.id }]));
    expect(await screen.findByText('Your message could not be sent')).toBeDefined();
  });
});
