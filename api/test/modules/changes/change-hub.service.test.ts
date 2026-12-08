import { CHANGE_LIMITS } from '@ismou-workspace/contracts';
import { createSilentLogger } from '@ismou-workspace/server-kit';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createChangeHub,
  type StreamClient,
} from '../../../src/modules/changes/change-hub.service';

interface FakeStream extends StreamClient {
  chunks: string[];
  ended: boolean;
}

function client(overrides: Partial<StreamClient> = {}): FakeStream {
  const stream: FakeStream = {
    accountId: 'ada',
    appId: 'calendar',
    scope: new Set(['contacts.contact:read']),
    token: 'token',
    expiresAt: new Date(Date.now() + 600_000),
    chunks: [],
    ended: false,
    write: (chunk) => stream.chunks.push(chunk),
    end: () => {
      stream.ended = true;
    },
    ...overrides,
  };
  return stream;
}

const events = (stream: FakeStream) =>
  stream.chunks.filter((chunk) => chunk.includes('event:')).map((chunk) => chunk.split('\n')[1]);

function createHub(valid = true) {
  return createChangeHub({ isTokenValid: async () => valid, logger: createSilentLogger() });
}

afterEach(() => {
  vi.useRealTimers();
});

describe('the change hub', () => {
  it('sends a notice to the streams of its audience only', () => {
    const hub = createHub();
    const calendar = client();
    const mail = client({ appId: 'mail', scope: new Set(['mail.email:read']) });
    const grace = client({ accountId: 'grace' });
    for (const stream of [calendar, mail, grace]) hub.open(stream, undefined);

    hub.publish({ accountIds: new Set(['ada']), permission: 'contacts.contact:read' }, 'entity', {
      type: 'contacts.contact',
    });
    hub.publish({ accountIds: new Set(['ada']), appId: 'mail' }, 'topic', { topic: 'labels' });

    expect(events(calendar)).toEqual(['event: entity']);
    expect(events(mail)).toEqual(['event: topic']);
    expect(events(grace)).toEqual([]);
  });

  it('starts each stream at its position, and resumes one from it', () => {
    const hub = createHub();
    const first = client();
    hub.open(first, undefined);
    const position = first.chunks[0]?.match(/^id: (\S+)/)?.[1];
    hub.publish({}, 'platform', { scope: 'apps' });

    const resumed = client();
    hub.open(resumed, position);

    expect(events(resumed)).toEqual(['event: platform']);
  });

  it('resets a stream resuming from what it no longer keeps', () => {
    vi.useFakeTimers();
    const hub = createHub();
    const first = client();
    hub.open(first, undefined);
    const position = first.chunks[0]?.match(/^id: (\S+)/)?.[1];
    hub.publish({}, 'platform', { scope: 'apps' });
    vi.advanceTimersByTime(CHANGE_LIMITS.replayMs + 1);
    hub.publish({}, 'platform', { scope: 'apps' });

    const resumed = client();
    hub.open(resumed, position);

    expect(events(resumed)).toEqual(['event: reset']);
  });

  it('closes the oldest of too many streams of one account through one app', () => {
    const hub = createHub();
    const streams = Array.from({ length: CHANGE_LIMITS.streamsPerAccountApp + 1 }, () => client());
    for (const stream of streams) hub.open(stream, undefined);

    expect(streams[0]?.ended).toBe(true);
    expect(streams.slice(1).every((stream) => !stream.ended)).toBe(true);
    expect(hub.size()).toBe(CHANGE_LIMITS.streamsPerAccountApp);
  });

  it('closes a stream as its token expires, or once it is revoked', async () => {
    vi.useFakeTimers();
    const hub = createHub(false);
    const expiring = client({ expiresAt: new Date(Date.now() + 1000) });
    const revoked = client({ accountId: 'grace' });
    hub.open(expiring, undefined);
    hub.open(revoked, undefined);

    vi.advanceTimersByTime(1000);
    expect(expiring.ended).toBe(true);
    expect(revoked.ended).toBe(false);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(revoked.ended).toBe(true);
  });

  it('closes an app’s streams, an account’s, or all of them', () => {
    const hub = createHub();
    const calendar = client();
    const mail = client({ appId: 'mail' });
    const grace = client({ accountId: 'grace', appId: 'mail' });
    for (const stream of [calendar, mail, grace]) hub.open(stream, undefined);

    hub.closeApp('calendar');
    expect([calendar.ended, mail.ended, grace.ended]).toEqual([true, false, false]);
    hub.closeAccount('grace');
    expect([mail.ended, grace.ended]).toEqual([false, true]);
    hub.closeAll();
    expect(mail.ended).toBe(true);
  });
});
