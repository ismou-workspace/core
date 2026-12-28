import { setAppTransport } from '@ismou-workspace/app-client';
import { coreTransport } from '@ismou-workspace/app-react';
import { DEFAULT_PREFERENCES } from '@ismou-workspace/contracts';
import { CORE_WEB_API_PATHS } from '@ismou-workspace/core-contracts';
import { LocaleProvider } from '@ismou-workspace/translations/react';
import { createQueryClient } from '@ismou-workspace/web-kit';
import { stubFetch } from '@ismou-workspace/web-kit/testing';
import { QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AnswerPanelProps } from '../../../src/shared/answer/answer-props';
import { BarView } from '../../../src/shared/bar/bar-view';
import { SignedInSession } from '../../../src/shared/session/session-gate';
import { barRoutesStubs, write } from '../../support/bar';
import { MEMBER } from '../../support/fixtures';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const Answer = ({ question }: AnswerPanelProps) => <p>Answering: {question?.text}</p>;

function renderView(navigate = vi.fn()) {
  setAppTransport(coreTransport);
  const router = createMemoryRouter([
    {
      path: '/',
      element: (
        <LocaleProvider locale="en">
          <SignedInSession current={MEMBER} preferences={DEFAULT_PREFERENCES} live={false}>
            <BarView answer={Answer} navigate={navigate} />
          </SignedInSession>
        </LocaleProvider>
      ),
    },
  ]);
  const queryClient = createQueryClient();
  queryClient.setQueryDefaults([], { retry: false });
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return navigate;
}

describe('the bar on a page of the core', () => {
  it('offers to ask Artemis last, and Tab asks with the text', async () => {
    stubFetch(barRoutesStubs());
    renderView();
    const input = await write('zzzz');
    await waitFor(() =>
      expect(screen.getAllByRole('option').at(-1)?.textContent).toContain('zzzz'),
    );

    fireEvent.keyDown(input, { key: 'Tab' });

    expect(await screen.findByText('Answering: zzzz')).toBeDefined();
    expect((input as HTMLInputElement).value).toBe('');
  });

  it('goes to a setting by the core’s router', async () => {
    stubFetch(barRoutesStubs());
    const navigate = renderView();
    await write('preferences');

    fireEvent.click(await screen.findByRole('option', { name: /Préférences/ }));

    expect(navigate).toHaveBeenCalledWith('/settings');
  });

  it('turns compact rows on for the account', async () => {
    const sent: unknown[] = [];
    stubFetch({
      ...barRoutesStubs(),
      'GET /api/commands': () =>
        Response.json({
          commands: [
            {
              id: 'core:toggle-compact-rows',
              app: { id: 'core', name: 'Ismou', iconUrl: 'http://core.test/brand/settings.svg' },
              icon: 'rows',
              label: 'Compact rows',
              keywords: [],
              run: { kind: 'core', action: 'toggle-compact-rows' },
            },
          ],
        }),
      [`PATCH ${CORE_WEB_API_PATHS.currentAccountPreferences}`]: ({ init }) => {
        sent.push(JSON.parse(String(init?.body)));
        return Response.json({ ...DEFAULT_PREFERENCES, compactRows: true });
      },
    });
    renderView();
    await write('compact');

    fireEvent.click(await screen.findByRole('option', { name: /Compact rows/ }));

    await waitFor(() => expect(sent).toEqual([{ compactRows: true }]));
  });
});
