import { describe, expect, it } from 'vitest';
import { threadItemsOf } from '../src/client/thread-items.ts';
import { ARTEMIS_METADATA_KEY, type ArtemisUIMessage, type MessageMetadata } from '../src/index.ts';

const metadata = (createdAt: string, extra: Partial<MessageMetadata> = {}): MessageMetadata => ({
  parentId: null,
  versionIds: ['x'],
  createdAt,
  ...extra,
});

const person = (id: string, createdAt: string, text: string): ArtemisUIMessage => ({
  id,
  role: 'user',
  metadata: metadata(createdAt),
  parts: [{ type: 'text', text }],
});

const answer = (
  id: string,
  parts: ArtemisUIMessage['parts'],
  extra: Partial<MessageMetadata> = {},
): ArtemisUIMessage => ({
  id,
  role: 'assistant',
  metadata: metadata('2026-12-28T12:00:00.000Z', { status: 'complete', ...extra }),
  parts,
});

const read = (toolCallId: string, subject: string): ArtemisUIMessage['parts'][number] => ({
  type: 'tool-read_entity',
  toolCallId,
  state: 'output-available',
  input: {},
  output: { output: null, exitCode: null, sources: [], files: [], error: null },
  callProviderMetadata: { [ARTEMIS_METADATA_KEY]: { subject } },
});

describe('threadItemsOf', () => {
  it('separates days and joins bubbles of one side', () => {
    const items = threadItemsOf([
      person('a', '2026-12-27T12:00:00.000Z', 'One'),
      person('b', '2026-12-28T12:00:00.000Z', 'Two'),
      answer('c', [{ type: 'text', text: 'First.\n\nSecond.' }]),
    ]);
    expect(items.map((item) => item.kind)).toEqual([
      'day',
      'message',
      'day',
      'message',
      'answer',
      'answer',
    ]);
    expect(items[4]).toMatchObject({ joinsPrevious: false, joinsNext: true, side: 'artemis' });
    expect(items[5]).toMatchObject({ joinsPrevious: true, joinsNext: false });
  });

  it('gathers what was read, and places waits and traces where they happened', () => {
    const trace = {
      toolUseId: 't1',
      appId: 'calendar',
      text: 'Moved “Vet”',
      effect: 'change' as const,
      ref: null,
      url: null,
      undo: 'available' as const,
    };
    const items = threadItemsOf([
      answer('c', [
        read('r1', 'Vet'),
        read('r2', 'Gym'),
        { type: 'data-trace', id: 't1', data: trace },
        { type: 'text', text: 'Done.' },
      ]),
    ]);
    expect(items.map((item) => item.kind)).toEqual(['day', 'read', 'trace', 'answer']);
    expect(items[1]).toMatchObject({ subjects: ['Vet', 'Gym'] });
  });

  it('shows what waits to join until it has', () => {
    const data = {
      id: 's',
      text: 'And Friday?',
      fileIds: [],
      entities: [],
      at: '2026-12-28T12:00:00Z',
    };
    const waiting = threadItemsOf([answer('c', [{ type: 'data-queued', data }])]);
    expect(waiting.at(-1)).toMatchObject({ kind: 'steer', waiting: true, side: 'person' });
    const joined = threadItemsOf([
      answer('c', [
        { type: 'data-queued', data },
        { type: 'data-steer', data },
      ]),
    ]);
    expect(joined.filter((item) => item.kind === 'steer')).toHaveLength(1);
  });

  it('says why an answer failed', () => {
    const items = threadItemsOf([answer('c', [], { status: 'failed', error: 'limit' })]);
    expect(items.at(-1)).toMatchObject({ kind: 'failed', error: 'limit' });
  });
});
