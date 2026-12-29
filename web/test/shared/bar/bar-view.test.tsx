import { BAR_API_PATHS } from '@ismou-workspace/core-contracts';
import { navigateToUrl } from '@ismou-workspace/web-kit';
import { stubFetch } from '@ismou-workspace/web-kit/testing';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  barRoutesStubs,
  field,
  renderBar,
  results,
  start,
  streamedSearch,
  write,
} from '../../support/bar';

vi.mock('@ismou-workspace/web-kit', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@ismou-workspace/web-kit')>()),
  navigateToUrl: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const options = () => screen.queryAllByRole('option').map((row) => row.textContent ?? '');
const selected = () => screen.getByRole('option', { selected: true }).textContent ?? '';

function setup() {
  const search = streamedSearch();
  const fetchMock = stubFetch(barRoutesStubs(search));
  renderBar();
  return { search, fetchMock };
}

describe('the bar', () => {
  it('finds commands and settings without accents, in one flat list', async () => {
    setup();

    await write('reglages');
    await waitFor(() => expect(options()[0]).toContain('Réglages système'));

    await write('preferences');
    await waitFor(() => expect(options().join()).toContain('Préférences'));
    // Results are drawn flat: no group, no app's name over its rows.
    expect(screen.queryAllByRole('group')).toHaveLength(0);
  });

  it('offers first the command whose text looks like this, last the others taking one', async () => {
    setup();

    await write('ada@example.com');

    // Asking her comes after everything else.
    await waitFor(() => expect(options()).toHaveLength(3));
    expect(options()[0]).toContain('Write to');
    expect(options()[1]).toContain('New note');
    expect(options()[2]).toContain('Artemis');
  });

  it('gives a command what was typed, keeping the query of its address', async () => {
    setup();
    const open = vi.spyOn(window, 'open').mockReturnValue(null);

    const input = await write('buy milk');
    await waitFor(() => expect(options()[0]).toContain('New note'));
    fireEvent.keyDown(input, { key: 'Enter', ctrlKey: true });

    expect(open).toHaveBeenCalledWith(
      'http://notes.test/new?kind=page&text=buy+milk',
      '_blank',
      'noopener',
    );
    open.mockRestore();
  });

  it('shows each group as it arrives, a late one below the selected row', async () => {
    const { search } = setup();

    await write('report');
    await waitFor(() => expect(options().join()).toContain('New note'));
    await search.send(start(['drive.file', 'Drive'], ['mail.message', 'Mail']));
    expect(screen.getByText('Searching Drive…')).toBeDefined();
    await search.send(results('mail.message', 'Mail', 'Report by mail'));
    fireEvent.pointerMove(screen.getByRole('option', { name: /Report by mail/ }));
    expect(selected()).toContain('Report by mail');

    await search.send(results('drive.file', 'Drive', 'Report in drive'), { kind: 'end' });

    const rows = options();
    const at = (name: string) => rows.findIndex((row) => row.includes(name));
    // Ranked before Mail, but late: it goes below, and the chosen row stays.
    expect(at('Report in drive')).toBeGreaterThan(at('Report by mail'));
    expect(selected()).toContain('Report by mail');
    expect(screen.queryByText(/Searching/)).toBeNull();
  });

  it('lists results flat, apps in order and five at most', async () => {
    const { search } = setup();

    await write('report');
    await waitFor(() => expect(options().join()).toContain('New note'));
    await search.send(
      start(['drive.file', 'Drive'], ['mail.message', 'Mail']),
      results('drive.file', 'Drive', 'A', 'B'),
      results('mail.message', 'Mail', 'C', 'D', 'E', 'F'),
      { kind: 'end' },
    );

    expect(screen.queryAllByRole('group')).toHaveLength(0);
    // Five results, all apps together (the last of Mail's is not drawn), then the row asking Artemis.
    const rows = options();
    expect(rows).toHaveLength(6);
    const at = (name: string) => rows.findIndex((row) => row.includes(name));
    expect(at('A')).toBeGreaterThan(-1);
    expect(at('A')).toBeLessThan(at('B'));
    expect(at('B')).toBeLessThan(at('C'));
    expect(rows.some((row) => row.includes('F'))).toBe(false);
  });

  it('says who did not answer, and searches again on request', async () => {
    const { search, fetchMock } = setup();

    await write('report');
    await waitFor(() => expect(options().join()).toContain('New note'));
    await search.send(
      start(['drive.file', 'Drive']),
      { kind: 'failed', type: 'drive.file', providerId: 'drive', reason: 'timeout' },
      { kind: 'end' },
    );
    expect(screen.getByText('Drive didn’t answer.')).toBeDefined();
    const searches = () =>
      fetchMock.mock.calls.filter(([url]) => String(url).startsWith('/api/search')).length;
    const before = searches();

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    await waitFor(() => expect(searches()).toBe(before + 1));
  });

  it('says when there is nothing', async () => {
    const search = streamedSearch();
    stubFetch({
      ...barRoutesStubs(search),
      [`GET ${BAR_API_PATHS.commands}`]: () => Response.json({ commands: [] }),
    });
    renderBar();

    await write('zzz');
    await search.send(start(), { kind: 'end' });

    expect(await screen.findByText('No results for “zzz”')).toBeDefined();
  });

  it('says it is offline', async () => {
    setup();
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);

    await write('report');

    expect(screen.getByText('You’re offline. Search needs a connection.')).toBeDefined();
    vi.restoreAllMocks();
  });

  it('says Artemis is offline, search still working', async () => {
    stubFetch({
      ...barRoutesStubs(),
      'GET /api/artemis/capabilities': () =>
        Response.json({
          asleep: 'no-key',
          sandbox: false,
          visuals: false,
          dictation: null,
          webSearch: false,
          imageGeneration: false,
        }),
    });
    renderBar();

    await write('report');

    expect(await screen.findByText('Artemis is offline. Search still works.')).toBeDefined();
  });

  it('opens an entity of another app, and offers to see all', async () => {
    const { search } = setup();
    await write('report');
    const first = start(['drive.file', 'Drive']);
    if (first.kind !== 'start') throw new Error('Expected a start.');
    const [group] = first.groups;
    if (group) group.app.searchUrl = 'http://drive.test/search?q=report';
    await search.send(first, { ...results('drive.file', 'Drive', 'Plan'), more: true } as never, {
      kind: 'end',
    });

    expect(screen.getByRole('option', { name: /See all in Drive/ })).toBeDefined();
    fireEvent.click(screen.getByRole('option', { name: /Plan/ }));

    expect(navigateToUrl).toHaveBeenCalledWith('http://drive.test/files/Plan');
  });

  it('sends nothing shorter than two characters', async () => {
    const { fetchMock } = setup();

    await write('r');
    await new Promise((resolve) => setTimeout(resolve, 300));

    expect(fetchMock.mock.calls.some(([url]) => String(url).startsWith('/api/search'))).toBe(false);
  });

  it('moves with the arrows, empties then closes with Escape', async () => {
    setup();
    const input = await write('e');
    await waitFor(() => expect(options().length).toBeGreaterThan(1));
    const first = selected();

    fireEvent.keyDown(input, { key: 'ArrowDown' });
    expect(selected()).not.toBe(first);

    fireEvent.keyDown(input, { key: 'Escape' });
    expect((await field()).getAttribute('value')).toBe('');
    expect(screen.queryByRole('option')).toBeNull();
  });
});
