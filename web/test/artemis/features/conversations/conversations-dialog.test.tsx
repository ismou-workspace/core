import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MAIN, renderThread, SIDE } from '../../../support/thread';

const summary = (id: string, title: string | null, more = {}) => ({
  id,
  title,
  isMain: id === MAIN,
  updatedAt: new Date().toISOString(),
  running: false,
  unread: false,
  ...more,
});

const LIST = [summary(MAIN, null), summary(SIDE, 'Garden plans', { unread: true })];

const list = { 'GET /api/artemis/conversations': () => Response.json(LIST) };

async function openDialog() {
  fireEvent.click(await screen.findByRole('button', { name: 'Conversations' }));
  const dialog = await screen.findByRole('dialog', { name: 'Conversations' });
  await within(dialog).findByText('Garden plans');
  return dialog;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('the conversations', () => {
  it('lists the main one first, and opens the chosen one', async () => {
    const { router } = renderThread(list);
    const dialog = await openDialog();

    const [first] = within(dialog).getAllByRole('listitem');
    expect(first?.textContent).toContain('Main conversation');
    expect(within(dialog).getByRole('img', { name: 'New answer' })).toBeDefined();
    expect(router.state.location.pathname).toBe('/');

    fireEvent.click(within(dialog).getByRole('button', { name: /^Garden plans/ }));
    await waitFor(() => expect(router.state.location.pathname).toBe(`/conversations/${SIDE}`));
  });

  it('marks what was found, and opens a message at its place', async () => {
    const { router } = renderThread({
      ...list,
      'GET /api/artemis/search': () =>
        Response.json({
          groups: [
            { kind: 'conversations', total: 0, items: [] },
            {
              kind: 'messages',
              total: 1,
              items: [
                {
                  id: 'message-1',
                  conversation: { id: SIDE, title: 'Garden plans' },
                  author: 'person',
                  createdAt: new Date().toISOString(),
                  excerpt: 'plant the roses',
                },
              ],
            },
          ],
        }),
    });
    const dialog = await openDialog();

    fireEvent.change(within(dialog).getByRole('searchbox'), { target: { value: 'roses' } });

    expect((await within(dialog).findByText('roses')).tagName).toBe('MARK');
    expect(within(dialog).getByRole('button', { name: 'Conversations 0' })).toHaveProperty(
      'disabled',
      true,
    );
    fireEvent.click(within(dialog).getByRole('button', { name: /plant the/ }));
    await waitFor(() => expect(router.state.location.search).toBe('?message=message-1'));
  });

  it('renames a conversation', async () => {
    const asked: unknown[] = [];
    renderThread({
      ...list,
      [`PATCH /api/artemis/conversations/${SIDE}`]: ({ init }) => {
        asked.push(JSON.parse(String(init?.body)));
        return Response.json(summary(SIDE, 'Roses'));
      },
    });
    const dialog = await openDialog();

    fireEvent.keyDown(within(dialog).getByRole('button', { name: 'Actions for Garden plans' }), {
      key: 'Enter',
    });
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Rename' }));
    const field = await screen.findByRole('textbox', { name: 'Name' });
    fireEvent.change(field, { target: { value: 'x'.repeat(201) } });
    expect(screen.getByText('200 characters at most')).toBeDefined();
    fireEvent.change(field, { target: { value: 'Roses' } });
    fireEvent.click(screen.getByRole('button', { name: 'Rename' }));

    expect(await screen.findByText('Conversation renamed')).toBeDefined();
    expect(asked).toEqual([{ title: 'Roses' }]);
  });

  it('deletes everything from her name’s menu, and starts fresh', async () => {
    const deleted = vi.fn(() => new Response(null, { status: 204 }));
    renderThread({ ...list, 'DELETE /api/artemis/conversations': deleted });
    await openDialog();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));

    fireEvent.keyDown(screen.getByRole('button', { name: /Artemis/ }), { key: 'Enter' });
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Delete all conversations' }));
    expect(await screen.findByText(/your 1 other conversations are deleted/)).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Delete all' }));

    expect(await screen.findByText(/We’re starting fresh/)).toBeDefined();
    expect(deleted).toHaveBeenCalled();
  });

  it('names its search field in a hidden label, and says what to search in its placeholder', async () => {
    renderThread(list);
    const dialog = await openDialog();

    const field = within(dialog).getByRole('searchbox', { name: 'Search conversations' });
    expect(field.getAttribute('placeholder')).toBe('Search conversations');
    // The label is for readers only: the placeholder is what shows.
    expect(
      within(dialog).getByText('Search conversations', { selector: 'label' }).className,
    ).toContain('sr-only');
  });
});
