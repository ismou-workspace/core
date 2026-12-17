import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useDebounce } from 'use-debounce';
import { fetchSearch, type SearchKind, type SearchResults } from '../../api/search.api';

/** The query reaches the core once typing settles. */
export const SEARCH_DEBOUNCE_MS = 250;

const SEARCH_QUERY_KEY = ['search'] as const;

/** The results of one search, and the query they answer (the ones shown may be the last). */
interface AnsweredSearch {
  query: string;
  results: SearchResults;
}

function useSearchQuery(query: string, kind: SearchKind | undefined, enabled: boolean) {
  return useQuery({
    queryKey: [...SEARCH_QUERY_KEY, query, kind ?? 'all'],
    queryFn: async ({ signal }): Promise<AnsweredSearch> => ({
      query,
      results: await fetchSearch({ query, kind }, signal),
    }),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export interface AdminSearch {
  /** The results shown: of the kind chosen, else of every kind the account may read. */
  groups: SearchResults['groups'];
  /** How many results each kind holds, for the chips: the kinds the account may read. */
  totals: ReadonlyMap<SearchKind, number>;
  /** The query the results shown answer: empty, they are what administrators likely look for. */
  answered: string;
  loading: boolean;
  failed: boolean;
}

/**
 * The search across Admin, while the palette is open (`enabled`): the core's apps and accounts
 * matching the query, asked once typing settles; the last results stay meanwhile. Narrowed to
 * one kind, every kind's totals still come from the search of all.
 */
export function useAdminSearch(
  query: string,
  kind: SearchKind | undefined,
  enabled: boolean,
): AdminSearch {
  const trimmed = query.trim();
  const [settled] = useDebounce(trimmed, SEARCH_DEBOUNCE_MS);
  const all = useSearchQuery(settled, undefined, enabled);
  const narrowed = useSearchQuery(settled, kind, enabled && kind !== undefined);
  const shown = kind ? narrowed : all;

  return {
    groups: shown.data?.results.groups ?? [],
    totals: new Map(all.data?.results.groups.map((group) => [group.kind, group.total])),
    answered: shown.data?.query ?? '',
    loading: enabled && (settled !== trimmed || shown.isPending || shown.isPlaceholderData),
    failed: shown.isError,
  };
}
