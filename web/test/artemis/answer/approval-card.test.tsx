import type { Wait } from '@ismou-workspace/artemis-contracts';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApprovalCard } from '../../../src/artemis/answer/approval-card';
import { APPROVAL, renderAnswer } from '../../support/answer';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const ANSWER = 'POST /api/artemis/conversations/c1/turn/waits/wait-1';
const withApproval = (over: Partial<typeof APPROVAL.approval>): Wait => ({
  ...APPROVAL,
  approval: { ...APPROVAL.approval, ...over },
});
const card = (wait: Wait, outcome: 'denied' | null = null) => (
  <ApprovalCard conversationId="c1" wait={wait} outcome={outcome} />
);
const buttons = () => screen.getAllByRole('button').map((button) => button.textContent);

describe('asking to agree', () => {
  it.each([
    [{ effect: 'change' as const }, 'Change “Vet”?', 'Change'],
    [{ effect: 'change' as const, adds: true }, 'Add “Vet”?', 'Add'],
    [{ effect: 'trash' as const }, 'Move “Vet” to trash?', 'Move to trash'],
    [{ effect: 'invite' as const }, 'Invite people to “Vet”?', 'Invite'],
    [{ effect: 'share' as const }, 'Share “Vet”?', 'Share'],
    [{ effect: 'destroy' as const }, 'Delete “Vet” permanently?', 'Delete'],
  ])('names what %o does on the title and the button', async (over, title, verb) => {
    renderAnswer(card(withApproval(over)));

    expect(await screen.findByText(title)).toBeDefined();
    expect(screen.getByRole('button', { name: verb })).toBeDefined();
  });

  it('offers only the buttons the core allows', async () => {
    renderAnswer(card(withApproval({ canAllowRest: false, canAlwaysAllow: false })));

    await screen.findByRole('button', { name: 'Change' });
    expect(buttons()).toEqual(['Change', 'Deny']);
  });

  it('shows everything of a message about to leave, with Send and Edit', async () => {
    renderAnswer(
      card(
        withApproval({
          kind: 'proposal',
          effect: 'send',
          title: 'Plans',
          recipients: 'grace@example.org',
          canEdit: true,
          rows: [{ label: 'To', before: null, after: 'grace@example.org' }],
        }),
      ),
    );

    expect(await screen.findByText('grace@example.org')).toBeDefined();
    expect(screen.getByText('To grace@example.org')).toBeDefined();
    expect(buttons()).toEqual(['Send', 'Edit']);
  });

  it('takes the focus without a button, so that Enter alone agrees to nothing', async () => {
    const fetched = renderAnswer(card(APPROVAL));

    const group = await screen.findByRole('group', { name: 'Change “Vet”?' });
    await waitFor(() => expect(document.activeElement).toBe(group));
    fireEvent.keyDown(group, { key: 'Enter' });
    expect(fetched.mock.calls.filter(([, init]) => init?.method === 'POST')).toEqual([]);
  });

  it('says it could not send the answer, and keeps the card', async () => {
    renderAnswer(card(APPROVAL), { [ANSWER]: () => new Response(null, { status: 500 }) });

    fireEvent.click(await screen.findByRole('button', { name: 'Change' }));
    expect(await screen.findByRole('alert')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Change' })).toBeDefined();
  });

  it('folds to its title and outcome once ended', async () => {
    renderAnswer(card(APPROVAL, 'denied'));

    expect(await screen.findByText('Denied')).toBeDefined();
    expect(screen.queryByText('10:30')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });
});
