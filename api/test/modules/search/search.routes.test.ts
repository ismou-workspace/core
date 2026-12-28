import { BAR_API_PATHS, type SearchChunk } from '@ismou-workspace/core-contracts';
import { createLogger } from '@ismou-workspace/server-kit';
import { createTestBrowser, type TestBrowser } from '@ismou-workspace/test-kit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { consumerOf, type ProviderApp, startProviderApp } from '../../support/entity-consumer';
import { register, signInToApp, startTestCore, type TestCore } from '../../support/test-core';
import { FOLDER_TYPE, NOTE_TYPE } from '../../support/test-types';

let core: TestCore;
let ada: TestBrowser;
let grace: TestBrowser;
let adaId: string;
let graceId: string;
let notes: ProviderApp;
let jotter: ProviderApp;
/** Everything the core logged. */
let logged: string[];
/** The signal of every call the core made to a provider's list. */
let calls: { url: string; signal: AbortSignal }[];

beforeEach(async () => {
  logged = [];
  calls = [];
  core = await startTestCore({
    logger: createLogger({ name: 'core', destination: { write: (line) => logged.push(line) } }),
    fetch: (input, init) => {
      const request = new Request(input, init);
      if (request.url.includes('/api/platform/entities/')) {
        calls.push({ url: request.url, signal: request.signal });
      }
      return fetch(request);
    },
  });
  ada = createTestBrowser();
  grace = createTestBrowser();
  adaId = (await register(core, ada, 'ada@example.com')).account.id;
  graceId = (await register(core, grace, 'grace@example.com', 'Grace Hopper')).account.id;
  notes = await startProviderApp(core, ada, 'notes', 'Notes', {
    search: '/find',
  });
  jotter = await startProviderApp(core, ada, 'jotter', 'Jotter');
  await signInToApp(ada, notes.app);
  await signInToApp(ada, jotter.app);
  await signInToApp(grace, notes.app);
  for (const { store } of [notes, jotter]) {
    store.seed({ type: NOTE_TYPE.id, ownerId: adaId, parentId: null, data: { title: 'Plan' } });
  }
});

afterEach(async () => {
  await notes.app.close();
  await jotter.app.close();
  await core.close();
});

const url = (query: Record<string, string>) =>
  `${core.api(BAR_API_PATHS.search)}?${new URLSearchParams(query)}`;

/** The chunks as they arrive. */
async function* chunksOf(response: Response): AsyncGenerator<SearchChunk> {
  let rest = '';
  const decoder = new TextDecoder();
  for await (const bytes of response.body as unknown as AsyncIterable<Uint8Array>) {
    const lines = (rest + decoder.decode(bytes, { stream: true })).split('\n');
    rest = lines.pop() ?? '';
    for (const line of lines) yield JSON.parse(line) as SearchChunk;
  }
}

async function search(browser: TestBrowser, query: Record<string, string>) {
  const response = await browser.request(url(query));
  expect(response.status).toBe(200);
  const chunks: SearchChunk[] = [];
  for await (const chunk of chunksOf(response)) chunks.push(chunk);
  return chunks;
}

const kindsOf = (chunks: SearchChunk[]) =>
  chunks.map((chunk) =>
    chunk.kind === 'results' || chunk.kind === 'failed'
      ? `${chunk.kind} ${chunk.type} ${chunk.kind === 'results' ? chunk.provider.id : chunk.providerId}`
      : chunk.kind,
  );

describe('search of everything', () => {
  it('answers one line per provider of each type, the host app’s first', async () => {
    const response = await ada.request(url({ q: 'plan', app: 'jotter', limit: '1' }));
    expect(response.headers.get('content-type')).toBe('application/x-ndjson');
    expect(response.headers.get('cache-control')).toBe('no-store, no-transform');
    expect(response.headers.get('x-accel-buffering')).toBe('no');
    const chunks: SearchChunk[] = [];
    for await (const chunk of chunksOf(response)) chunks.push(chunk);

    const [start] = chunks;
    expect(start).toMatchObject({
      kind: 'start',
      groups: [
        {
          type: FOLDER_TYPE.id,
          app: { id: 'notes', name: 'Notes', searchUrl: `${notes.app.url}/find?q=plan` },
          providers: ['notes', 'jotter'],
        },
        { type: NOTE_TYPE.id, providers: ['notes', 'jotter'] },
      ],
    });
    expect(kindsOf(chunks).slice(1, -1).sort()).toEqual([
      `results ${FOLDER_TYPE.id} jotter`,
      `results ${FOLDER_TYPE.id} notes`,
      `results ${NOTE_TYPE.id} jotter`,
      `results ${NOTE_TYPE.id} notes`,
    ]);
    expect(chunks.at(-1)).toEqual({ kind: 'end' });
    expect(notes.store.calls.at(-1)?.params).toEqual({ search: 'plan', limit: '2' });
  });

  it('narrows to a type, and says when there is more than it shows', async () => {
    notes.store.seed({
      type: NOTE_TYPE.id,
      ownerId: adaId,
      parentId: null,
      data: { title: 'Plan B' },
    });

    const chunks = await search(ada, { q: 'plan', type: NOTE_TYPE.id, limit: '1' });

    const results = chunks.flatMap((chunk) => (chunk.kind === 'results' ? [chunk] : []));
    expect(
      results.map(({ provider, entities, more }) => [provider.id, entities.length, more]).sort(),
    ).toEqual([
      ['jotter', 1, false],
      ['notes', 1, true],
    ]);
  });

  it('sends each answer as it comes, and gives up on a late provider', async () => {
    jotter.store.source.delayMs = 3_000;
    const response = await ada.request(url({ q: 'plan', type: NOTE_TYPE.id }));
    const started = Date.now();
    const chunks = chunksOf(response);

    expect((await chunks.next()).value).toMatchObject({ kind: 'start' });
    expect((await chunks.next()).value).toMatchObject({
      kind: 'results',
      provider: { id: 'notes' },
    });
    expect(Date.now() - started).toBeLessThan(1_000);
    expect((await chunks.next()).value).toEqual({
      kind: 'failed',
      type: NOTE_TYPE.id,
      providerId: 'jotter',
      reason: 'timeout',
    });
    expect((await chunks.next()).value).toEqual({ kind: 'end' });
  });

  it('asks no app the account never allowed, but what holds a share with it', async () => {
    // Grace allowed Notes only.
    await search(grace, { q: 'plan' });
    expect(jotter.store.calls).toEqual([]);

    const folder = jotter.store.seed({
      type: FOLDER_TYPE.id,
      ownerId: adaId,
      parentId: null,
      data: { name: 'Ours' },
    });
    await consumerOf(core, jotter.app, adaId).share(
      { type: FOLDER_TYPE.id, providerId: 'jotter', ownerId: adaId, id: folder.id },
      graceId,
      { permissions: ['read'] },
    );

    const chunks = await search(grace, { q: 'ours', type: FOLDER_TYPE.id });

    expect(chunks[0]).toMatchObject({ groups: [{ providers: ['notes', 'jotter'] }] });
  });

  it('is for the core’s session only', async () => {
    const response = await fetch(url({ q: 'plan' }), {
      headers: { authorization: `Bearer ${notes.app.accessTokenOf(adaId)}` },
    });

    expect(response.status).toBe(401);
  });

  it('stops every call when the browser leaves', async () => {
    notes.store.source.delayMs = 3_000;
    jotter.store.source.delayMs = 3_000;
    calls = [];
    const leaving = new AbortController();
    const response = await ada.request(url({ q: 'plan' }), { signal: leaving.signal });
    await chunksOf(response).next();
    await vi.waitFor(() => expect(calls).toHaveLength(4));
    expect(calls.map(({ signal }) => signal.aborted)).toEqual([false, false, false, false]);

    const started = Date.now();
    leaving.abort();

    await vi.waitFor(() => expect(calls.every(({ signal }) => signal.aborted)).toBe(true), {
      timeout: 1_000,
    });
    // Left, not timed out.
    expect(Date.now() - started).toBeLessThan(1_000);
  });

  it('never logs the text searched', async () => {
    notes.store.failWith(500);
    jotter.store.source.delayMs = 3_000;

    const chunks = await search(ada, { q: 'very-secret-words' });

    expect(chunks.filter((chunk) => chunk.kind === 'failed')).toHaveLength(4);
    expect(logged.length).toBeGreaterThan(0);
    expect(logged.join('')).not.toContain('very-secret-words');
    expect(notes.store.calls.at(-1)?.params).toMatchObject({ search: 'very-secret-words' });
    expect(calls.at(-1)?.url).toContain('very-secret-words');
  });
});
