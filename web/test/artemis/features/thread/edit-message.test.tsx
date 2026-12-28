import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { answer, conversation, MAIN, person, renderThread, text } from '../../../support/thread';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const EDIT = { name: 'Your message' };

async function editing() {
  const asked: unknown[] = [];
  const question = person('Mine');
  renderThread({
    'GET /api/artemis/conversations/main': () =>
      Response.json(conversation([question, answer([text('Hers')])])),
    [`POST /api/artemis/conversations/${MAIN}/turns`]: ({ init }) => {
      asked.push(JSON.parse(String(init?.body)));
      return new Response(null, { status: 500 });
    },
  });
  fireEvent.contextMenu(await screen.findByText('Mine'));
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Edit' }));
  return { asked, field: screen.getByRole('textbox', EDIT) as HTMLTextAreaElement };
}

describe('editing a message', () => {
  it('sends the new version on Enter, and comes back to it when refused', async () => {
    const { asked, field } = await editing();
    expect(
      screen.getByText('The messages after this one stay in the other version.'),
    ).toBeDefined();

    fireEvent.change(field, { target: { value: 'Changed' } });
    fireEvent.keyDown(field, { key: 'Enter' });

    await waitFor(() => expect(asked).toHaveLength(1));
    expect(asked[0]).toMatchObject({ kind: 'message', parentId: null, text: 'Changed' });
    await waitFor(() =>
      expect((screen.getByRole('textbox', EDIT) as HTMLTextAreaElement).value).toBe('Changed'),
    );
  });

  it('closes unchanged without sending', async () => {
    const { asked, field } = await editing();

    fireEvent.keyDown(field, { key: 'Enter' });

    await waitFor(() => expect(screen.queryByRole('textbox', EDIT)).toBeNull());
    expect(asked).toEqual([]);
    expect(screen.queryByText('Edit discarded')).toBeNull();
  });

  it('gives back what was discarded', async () => {
    const { field } = await editing();

    fireEvent.change(field, { target: { value: 'Draft' } });
    fireEvent.keyDown(field, { key: 'Escape' });

    expect(await screen.findByText('Edit discarded')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: /Undo/ }));
    await waitFor(() =>
      expect((screen.getByRole('textbox', EDIT) as HTMLTextAreaElement).value).toBe('Draft'),
    );
  });
});
