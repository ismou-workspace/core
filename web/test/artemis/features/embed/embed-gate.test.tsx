import { CORE_WEB_API_PATHS } from '@ismou-workspace/core-contracts';
import { LocaleProvider } from '@ismou-workspace/translations/react';
import { createQueryClient } from '@ismou-workspace/web-kit';
import { stubFetch } from '@ismou-workspace/web-kit/testing';
import { QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EmbedGate } from '../../../../src/artemis/features/embed/embed-gate';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const show = () =>
  render(
    <QueryClientProvider client={createQueryClient()}>
      <LocaleProvider locale="en">
        <EmbedGate>
          <p>The panel</p>
        </EmbedGate>
      </LocaleProvider>
    </QueryClientProvider>,
  );

describe('EmbedGate', () => {
  it('signs a signed-out person in by popup, back to a page of the embed', async () => {
    stubFetch({
      [`GET ${CORE_WEB_API_PATHS.currentSession}`]: () =>
        Response.json({ current: null, preferences: null }),
    });
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    show();

    fireEvent.click(await screen.findByRole('button', { name: 'Connect' }, { timeout: 3000 }));
    expect(open.mock.calls[0]?.[0]).toBe('/sign-in?return_to=%2Fembed%2Fsigned-in');
    expect(screen.queryByText('The panel')).toBeNull();
  });
});
