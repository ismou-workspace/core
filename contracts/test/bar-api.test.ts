import { describe, expect, it } from 'vitest';
import { BarCommandSchema, SearchChunkSchema, SearchQuerySchema } from '../src/bar-api.ts';

describe('search query', () => {
  it('asks five of each kind unless told, fifty at most', () => {
    expect(SearchQuerySchema.parse({ q: ' boat ' })).toEqual({ q: 'boat', limit: 5 });
    expect(SearchQuerySchema.parse({ q: 'boat', limit: '20' }).limit).toBe(20);
    expect(SearchQuerySchema.safeParse({ q: '  ' }).success).toBe(false);
    expect(SearchQuerySchema.safeParse({ q: 'x', limit: 51 }).success).toBe(false);
    expect(SearchQuerySchema.safeParse({ q: 'x'.repeat(201) }).success).toBe(false);
  });
});

describe('search chunks', () => {
  it('are told apart by their kind', () => {
    expect(SearchChunkSchema.parse({ kind: 'end' })).toEqual({ kind: 'end' });
    const failed = { kind: 'failed', type: 'notes.note', providerId: 'notes', reason: 'timeout' };
    expect(SearchChunkSchema.parse(failed)).toEqual(failed);
    expect(SearchChunkSchema.safeParse({ ...failed, reason: 'gone' }).success).toBe(false);
    expect(SearchChunkSchema.safeParse({ kind: 'more' }).success).toBe(false);
  });
});

describe('commands', () => {
  const command = {
    id: 'mail:write',
    app: { id: 'mail', name: 'Mail', iconUrl: 'http://mail.localhost/icon' },
    icon: 'pencil',
    label: 'Write an email',
    keywords: [],
  };

  it('open an address or run one of the core’s actions', () => {
    for (const run of [
      { kind: 'open', url: 'http://mail.localhost/compose' },
      { kind: 'core', action: 'sign-out' },
    ]) {
      expect(BarCommandSchema.safeParse({ ...command, run }).success).toBe(true);
    }
    const unknown = { kind: 'core', action: 'delete-everything' };
    expect(BarCommandSchema.safeParse({ ...command, run: unknown }).success).toBe(false);
  });
});
