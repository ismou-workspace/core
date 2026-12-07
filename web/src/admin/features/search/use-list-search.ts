import { useCallback } from 'react';
import { useSearchParams } from 'react-router';

/** The search param keeping the query a list page is filtered by (`?q=`). */
export const LIST_SEARCH_PARAM = 'q';

/** The address of a list page filtered by `query`. */
export function listSearchPath(path: string, query: string): string {
  return `${path}?${new URLSearchParams({ [LIST_SEARCH_PARAM]: query })}`;
}

export interface ListSearch {
  query: string;
  setQuery: (query: string) => void;
}

/**
 * The query filtering the list of the page (its `SearchBox`), kept in the address: another page
 * starts afresh, and the search across Admin can open the list filtered.
 */
export function useListSearch(): ListSearch {
  const [params, setParams] = useSearchParams();
  const query = params.get(LIST_SEARCH_PARAM) ?? '';
  const setQuery = useCallback(
    (next: string) =>
      setParams(
        (current) => {
          if (next) current.set(LIST_SEARCH_PARAM, next);
          else current.delete(LIST_SEARCH_PARAM);
          return current;
        },
        { replace: true },
      ),
    [setParams],
  );
  return { query, setQuery };
}
