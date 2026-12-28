import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OfflineAnswer } from '../../../src/artemis/answer/offline-answer';
import { renderAnswer } from '../../support/answer';
import { results, start } from '../../support/bar';
import { ADMINISTRATOR } from '../../support/fixtures';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const search = {
  'GET /api/search': () =>
    new Response(
      [
        start(['drive.file', 'Drive']),
        results('drive.file', 'Drive', 'a', 'b', 'c', 'd', 'e'),
        { kind: 'end' },
      ]
        .map((chunk) => `${JSON.stringify(chunk)}\n`)
        .join(''),
      { headers: { 'content-type': 'application/x-ndjson' } },
    ),
};

describe('asleep', () => {
  it('says why, and searches for up to four results', async () => {
    renderAnswer(<OfflineAnswer reason="limit" query="tax" />, search);

    expect(await screen.findByText(/monthly limit/)).toBeDefined();
    expect(await screen.findByText('a')).toBeDefined();
    expect(screen.queryByText('e')).toBeNull();
    expect(screen.queryByRole('link', { name: 'Fix this' })).toBeNull();
  });

  it('lets an administrator fix it', async () => {
    renderAnswer(<OfflineAnswer reason="no-key" query="tax" />, search, ADMINISTRATOR);

    const fix = await screen.findByRole('link', { name: 'Fix this' });
    expect(fix.getAttribute('href')).toBe('/settings/admin/services/artemis');
  });
});
