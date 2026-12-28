import type { ContentBlock } from '@anthropic-ai/sdk/resources/messages';
import { describe, expect, it } from 'vitest';
import { historyFor } from '../../../../src/modules/artemis/chat/conversation-history';
import type { MessageRecord } from '../../../../src/modules/artemis/conversations/message.repository';

const blocks: ContentBlock[] = [
  { type: 'thinking', thinking: 'Hm.', signature: 'signed' },
  { type: 'server_tool_use', id: 's1', name: 'web_search', input: { query: 'x' } } as never,
  {
    type: 'web_search_tool_result',
    tool_use_id: 's1',
    content: [{ type: 'web_search_result', url: 'https://example.org/', title: 'Found' }],
  } as never,
  { type: 'text', text: 'Here.', citations: null },
];

const answer = {
  author: 'assistant',
  model: 'anthropic:claude',
  content: { steps: [{ blocks, results: [], outputs: {}, times: [] }] },
} as unknown as MessageRecord;

const typesOf = (model: string) =>
  ((historyFor([answer], [], new Map(), { model })[0]?.content ?? []) as { type: string }[]).map(
    ({ type }) => type,
  );

describe('an answer given to another provider', () => {
  it('keeps its own reasoning and calls for the provider that wrote them', () => {
    expect(typesOf('anthropic:other')).toEqual(blocks.map(({ type }) => type));
  });

  it('gives another one the text of what a web call gave, and no reasoning', () => {
    expect(typesOf('mistral:large')).toEqual(['text', 'text']);
    const content = historyFor([answer], [], new Map(), { model: 'mistral:large' })[0]?.content;
    expect(JSON.stringify(content)).toContain('example.org');
  });
});
