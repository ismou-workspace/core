import type { ActionTrace } from '@ismou-workspace/artemis-contracts';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TraceLine } from '../../../src/artemis/answer/trace-line';
import { renderAnswer } from '../../support/answer';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const TRACE: ActionTrace = {
  toolUseId: 'call-1',
  appId: 'calendar',
  text: 'Moved “Vet”',
  effect: 'change',
  ref: null,
  url: 'http://calendar.test/events/vet',
  undo: 'available',
};

describe('what an answer did', () => {
  it('opens where it is, and takes it back', async () => {
    const navigate = vi.fn();
    const undo = vi.fn(() => Response.json({}));
    renderAnswer(<TraceLine conversationId="c1" trace={TRACE} onNavigate={navigate} />, {
      'POST /api/artemis/conversations/c1/traces/call-1/undo': undo,
    });

    fireEvent.click(await screen.findByRole('button', { name: 'View' }));
    expect(navigate).toHaveBeenCalledWith(TRACE.url);
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(undo).toHaveBeenCalled());
  });

  it('strikes what was taken back', async () => {
    renderAnswer(<TraceLine conversationId="c1" trace={{ ...TRACE, undo: 'done' }} />);

    expect(await screen.findByText(/undone/)).toBeDefined();
    expect(document.querySelector('del')?.textContent).toBe('Moved “Vet”');
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
  });
});
