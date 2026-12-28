import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HARDEST_CASE } from '../../support/hardest-case';
import { json, page, section, sent, showSettings } from '../../support/settings';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const info = (id: string, label: string) => ({ kind: 'info', id, label, value: 'x' });

describe('blocks', () => {
  it('draws every block', async () => {
    showSettings(
      page(
        { block: 'notice', tone: 'warning', title: 'Check your DNS' },
        {
          block: 'records',
          title: 'Records',
          copyAll: 'all',
          records: [
            {
              id: 'mx',
              purpose: 'Receive mail',
              status: { tone: 'danger', label: 'Not seen yet' },
              parts: [{ name: 'Value', value: 'mx.example.com' }],
            },
            { id: 'spf', purpose: 'Send mail', parts: [{ name: 'Value', value: 'v=spf1' }] },
          ],
        },
        {
          block: 'steps',
          steps: [
            { label: 'Download', state: 'done' },
            { label: 'Restart', state: 'to-come' },
          ],
        },
        { block: 'meter', label: 'Space', value: 1, max: 4, text: '1 of 4 GB' },
        {
          block: 'table',
          title: 'Usage',
          columns: [{ label: 'Model' }, { label: 'Cost', align: 'end' }],
          rows: [['Flash', '2 €']],
        },
        { block: 'text', text: 'ssh-ed25519 AAAA', format: 'code' },
        {
          block: 'views',
          id: 'names',
          views: [
            { label: 'Short', blocks: [section(info('short', 'Short name'))] },
            { label: 'Full', blocks: [section(info('full', 'Full name'))] },
          ],
        },
        { block: 'more', label: 'Optional records', blocks: [section(info('bimi', 'BIMI'))] },
        { block: 'gauge', fallback: { block: 'text', text: 'Older words', format: 'plain' } },
        { block: 'gauge' },
      ),
    );

    expect(await screen.findByText('Check your DNS')).toBeDefined();
    expect(screen.getByText('Not seen yet')).toBeDefined();
    expect(screen.getByText('mx.example.com')).toBeDefined();
    expect(screen.getByText('v=spf1')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Copy all' })).toBeDefined();
    expect(screen.getByText('Download')).toBeDefined();
    expect(screen.getByRole('progressbar', { name: 'Space' }).getAttribute('aria-valuenow')).toBe(
      '25',
    );
    expect(screen.getByRole('rowheader', { name: 'Flash' })).toBeDefined();
    expect(screen.getByText('ssh-ed25519 AAAA')).toBeDefined();
    expect(screen.queryByText('Full name')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Full' }));
    expect(screen.getByText('Full name')).toBeDefined();
    expect(screen.getByText('Optional records')).toBeDefined();
    expect(screen.getByText('Older words')).toBeDefined();
    expect(screen.getByText('This setting needs a newer version of Ismou.')).toBeDefined();
  });

  it('draws the hardest case whole', async () => {
    showSettings(HARDEST_CASE);
    expect(await screen.findByText('Mistral AI')).toBeDefined();
    expect(screen.getByText('Answers · key …7Kq2')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Actions for Mistral AI' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'Add a provider' })).toBeDefined();
    expect(screen.getByRole('button', { name: /^Answers/ })).toBeDefined();
    expect(screen.getByRole('button', { name: 'A little' })).toBeDefined();
    expect(screen.getByRole('button', { name: /Where Mistral runs/ })).toBeDefined();
    expect(screen.getByRole('button', { name: /Draws/ })).toHaveProperty('disabled', true);
    expect(screen.getByText('Add OpenAI to draw.')).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Add a provider' }));
    fireEvent.click(screen.getByRole('button', { name: /Dormice/ }));
    expect(screen.getByLabelText('Address')).toBeDefined();
    expect(screen.getByLabelText('Token')).toBeDefined();
  });

  it('searches, filters and pages a long list', async () => {
    const asked: string[] = [];
    const item = (id: string) => ({ id, title: `Mailbox ${id}` });
    showSettings(
      page({
        block: 'list',
        id: 'mailboxes',
        items: [item('a')],
        search: true,
        cursor: 'next',
        filters: [
          { value: 'own', label: 'Own' },
          { value: 'shared', label: 'Shared' },
        ],
      }),
      {
        'GET /api/settings/mail/account/pages/main/lists/mailboxes': ({ url }) => {
          asked.push(url.search);
          return json({ items: [item(url.searchParams.get('cursor') ? 'b' : 'z')] });
        },
      },
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Show more' }));
    expect(await screen.findByText('Mailbox b')).toBeDefined();
    expect(screen.getByText('Mailbox a')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Shared' }));
    expect(await screen.findByText('Mailbox z')).toBeDefined();
    expect(asked).toEqual(['?cursor=next', '?filter=shared']);
  });

  it('opens an item with details on a page of its own, its changes naming it', async () => {
    const answer = page({
      block: 'list',
      id: 'keys',
      items: [
        {
          id: 'brave',
          title: 'Brave Search',
          details: [section({ kind: 'toggle', id: 'on', label: 'In use', value: false })],
        },
      ],
    });
    const bodies: unknown[] = [];
    const { router } = showSettings(answer, {
      'PATCH /api/settings/mail/account/pages/main': (request) => {
        bodies.push(sent(request));
        return json(answer);
      },
    });
    fireEvent.click(await screen.findByRole('button', { name: /Brave Search/ }));
    expect(router.state.location.search).toBe('?item=keys%3Abrave');
    fireEvent.click(screen.getByRole('switch', { name: /In use/ }));
    await waitFor(() =>
      expect(bodies).toEqual([{ in: { list: 'keys', item: 'brave' }, values: { on: true } }]),
    );
  });

  it('lights the field a search result leads to', async () => {
    showSettings(
      page(section({ kind: 'toggle', id: 'remote', label: 'Remote pictures', value: false })),
      {},
      '/settings/apps/mail?field=remote',
    );
    await screen.findByRole('switch');
    await waitFor(() =>
      expect(document.querySelector('[data-field="remote"]')?.getAttribute('data-lit')).toBe(
        'true',
      ),
    );
  });
});
