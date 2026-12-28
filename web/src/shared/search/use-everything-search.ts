import type { SearchChunk } from '@ismou-workspace/core-contracts';
import { useEffect, useState } from 'react';
import { searchEverything } from './search.api';

export const SEARCH_DEBOUNCE_MS = 150;

/** Shorter texts are not sent. */
export const SEARCH_MIN_LENGTH = 2;

type Chunk<Kind extends SearchChunk['kind']> = Extract<SearchChunk, { kind: Kind }>;

export interface Search {
  query: string;
  types: Chunk<'start'>['types'];
  groups: Chunk<'start'>['groups'];
  results: Chunk<'results'>[];
  failed: Chunk<'failed'>[];
  done: boolean;
}

const empty = (query: string): Search => ({
  query,
  types: [],
  groups: [],
  results: [],
  failed: [],
  done: false,
});

function read(search: Search, chunk: SearchChunk): Search {
  switch (chunk.kind) {
    case 'start':
      return { ...search, types: chunk.types, groups: chunk.groups };
    case 'results':
      return { ...search, results: [...search.results, chunk] };
    case 'failed':
      return { ...search, failed: [...search.failed, chunk] };
    case 'end':
      return { ...search, done: true };
  }
}

/**
 * Searches everything as the person types, a later text cancelling the earlier one. What the
 * last search found stays shown until the next one starts answering.
 */
export function useEverythingSearch(query: string, app: string | undefined) {
  const [search, setSearch] = useState<Search>(empty(''));
  const [attempt, setAttempt] = useState(0);
  const sent = query.length >= SEARCH_MIN_LENGTH ? query : '';
  useEffect(() => {
    if (!sent) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      let found = empty(sent);
      try {
        for await (const chunk of searchEverything(sent, app, controller.signal)) {
          found = read(found, chunk);
          setSearch(found);
        }
      } catch {
        // The whole search failed: nothing more comes.
        if (!controller.signal.aborted) setSearch({ ...found, done: true });
      }
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [sent, app, attempt]);

  const shown = sent ? search : empty('');
  return {
    search: shown,
    /** Whether everything for this text came. */
    settled: !sent || (shown.query === sent && shown.done),
    retry: () => setAttempt((previous) => previous + 1),
  };
}
