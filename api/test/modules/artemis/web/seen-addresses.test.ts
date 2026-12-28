import { describe, expect, it } from 'vitest';
import type { MessageRecord } from '../../../../src/modules/artemis/conversations/message.repository';
import { createAnswerGuard } from '../../../../src/modules/artemis/policy/answer-guard';
import {
  addressesIn,
  createSeenAddresses,
} from '../../../../src/modules/artemis/web/seen-addresses';

const person = (content: Record<string, unknown>) =>
  ({
    author: 'person',
    content: { text: '', attachments: [], ...content },
  }) as unknown as MessageRecord;

describe('the addresses written in a text', () => {
  it('are found whole, without the punctuation around them', () => {
    const seen = createSeenAddresses();
    for (const address of addressesIn(
      'See https://example.org/a?b=1, (https://fr.wikipedia.org/wiki/Paris_(Texas)).',
    )) {
      seen.add(address);
    }
    expect(seen.has('https://example.org/a?b=1')).toBe(true);
    expect(seen.has('https://fr.wikipedia.org/wiki/Paris_(Texas)')).toBe(true);
    expect(seen.has('https://example.org/a?b=1#there')).toBe(true);
  });

  it('are exactly those: no other query, path or host', () => {
    const seen = createSeenAddresses();
    seen.add('https://example.org/a');
    for (const other of [
      'https://example.org/a?q=secret',
      'https://example.org/a/secret',
      'https://secret.example.org/a',
      'ftp://example.org/a',
      'not an address',
    ]) {
      expect(seen.has(other)).toBe(false);
    }
  });
});

describe('what an answer may fetch', () => {
  it('is anything until something from outside was read, then only what was seen', () => {
    const guard = createAnswerGuard([person({ text: 'Read https://example.org/mine' })]);
    expect(guard.mayFetch('https://anywhere.example/')).toBe(true);
    guard.ran('read_entity');
    expect(guard.mayFetch('https://anywhere.example/')).toBe(false);
    expect(guard.mayFetch('https://example.org/mine')).toBe(true);
    guard.found('https://result.example/');
    expect(guard.mayFetch('https://result.example/')).toBe(true);
  });

  it('counts what earlier messages of the conversation read or attached', () => {
    expect(createAnswerGuard([person({ entities: [{}] })]).readOutside).toBe(true);
    expect(createAnswerGuard([person({ page: { pageId: 'p', actions: [] } })]).readOutside).toBe(
      true,
    );
    const answered = {
      author: 'assistant',
      content: { steps: [{ blocks: [{ type: 'tool_use', name: 'open_file' }] }] },
    } as unknown as MessageRecord;
    expect(createAnswerGuard([answered]).readOutside).toBe(true);
    expect(createAnswerGuard([person({ text: 'Hello' })]).readOutside).toBe(false);
  });
});
