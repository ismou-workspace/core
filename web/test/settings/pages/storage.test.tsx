import { CORE_SETTINGS_PATHS } from '@ismou-workspace/contracts';
import { stubFetch } from '@ismou-workspace/web-kit/testing';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MEMBER, signedIn } from '../../support/fixtures';
import { renderRoute } from '../../support/render-route';
import { json, page } from '../../support/settings';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('the storage page', () => {
  it('draws the space used and puts the question in the bar, unsent', async () => {
    const fetch = stubFetch({
      ...signedIn(MEMBER),
      [`GET ${CORE_SETTINGS_PATHS.index}`]: () => json({ apps: [] }),
      'GET /api/settings/core/account/pages/storage': () =>
        json(
          page({
            block: 'meter',
            label: 'Space used',
            value: 1,
            max: 2,
            text: '1 GB of 2 GB used',
          }),
        ),
    });
    renderRoute('/settings/sources/storage');
    expect(await screen.findByText('1 GB of 2 GB used')).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: "See what's taking up space" }));

    await waitFor(() => expect(screen.getByDisplayValue("What's taking up space?")).toBeDefined());
    expect(fetch.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false);
  });
});
