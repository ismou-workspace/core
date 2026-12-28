import type { ConversationCompaction } from '@ismou-workspace/artemis-contracts';

/** A conversation at 48K tokens of a 60K trigger, with one span already written. */
export const COMPACTION: ConversationCompaction = {
  status: 'idle',
  budget: {
    tokens: 48_000,
    turnTokens: 36_000,
    summaryTokens: 6_000,
    overheadTokens: 6_000,
    triggerTokens: 60_000,
    windowTokens: 1_000_000,
    turns: 2,
    compactedTurns: 3,
    summariesShown: 1,
    compactable: true,
  },
  spans: [
    {
      id: 's-ab23c',
      endMessageId: 'answer-3',
      firstTurn: 1,
      lastTurn: 3,
      small: 'The engines were compared.',
      detailed: 'The detailed account of the span.',
      keywords: [],
      ledger: [{ turn: 1, tool: 'search', input: 'engines', outcome: 'done' }],
      model: 'glm-5.3-flash',
      inputTokens: 40_000,
      outputTokens: 900,
      createdAt: new Date(0).toISOString(),
    },
  ],
};
