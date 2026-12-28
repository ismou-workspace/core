import { cleanup, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { conversation, person, renderThread } from '../../../support/thread';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const marked = (content: string) =>
  screen.getByText(content).closest('[data-message-id]')?.className;

describe('a page opened at a message', () => {
  it('reads around it, marks it and drops the parameter', async () => {
    const wanted = person('Wanted');
    const { router, fetched } = renderThread(
      {
        'GET /api/artemis/conversations/main': () =>
          Response.json(conversation([wanted, person('Other')])),
      },
      `/?message=${wanted.id}`,
    );

    await screen.findByText('Wanted');
    await waitFor(() => expect(marked('Wanted')).toContain('bg-mist'));
    expect(marked('Other')).not.toContain('bg-mist');
    await waitFor(() => expect(router.state.location.search).toBe(''));
    expect(JSON.stringify(fetched.mock.calls)).toContain(`around=${wanted.id}`);
  });
});
