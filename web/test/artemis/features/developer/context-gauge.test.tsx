import type { ConversationCompaction } from '@ismou-workspace/artemis-contracts';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ContextUsage } from '../../../../src/artemis/features/developer/context-gauge';
import { renderAnswer } from '../../../support/answer';
import { COMPACTION } from '../../../support/compaction';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const open = (compaction: ConversationCompaction, onSummaries = () => {}) => {
  renderAnswer(<ContextUsage compaction={compaction} onSummaries={onSummaries} />);
  fireEvent.click(screen.getByRole('button'));
};

describe('the context gauge', () => {
  it('says what fills the context, and leads to the summaries', () => {
    const onSummaries = vi.fn();
    open(COMPACTION, onSummaries);

    expect(screen.getByText('48,000 of 60,000 tokens')).toBeDefined();
    expect(screen.getByText('3 turns')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'View summaries' }));
    expect(onSummaries).toHaveBeenCalled();
  });

  it('says summaries are paused', () => {
    open({ ...COMPACTION, status: 'paused', spans: [] });

    expect(screen.getByText('Summaries are paused')).toBeDefined();
    expect(screen.getByText('No summaries yet')).toBeDefined();
  });
});
