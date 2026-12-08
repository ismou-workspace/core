import { AccountWithPermissionsSchema } from '@ismou-workspace/core-contracts';
import { fetchJson } from '@ismou-workspace/web-kit';
import { z } from 'zod';

/*
 * The core's search across Admin (`api/src/modules/search`). Its path and schemas belong in the
 * contracts with the core's other routes; until they are there, they live here and in the API.
 */

/** GET `?q=&kind=` → `SearchResults`. */
export const CORE_SEARCH_PATH = '/api/search';

/** What the search looks into, in the order its groups come. */
export const SEARCH_KINDS = ['app', 'account'] as const;

export type SearchKind = (typeof SEARCH_KINDS)[number];

const AppSearchResultSchema = z.object({
  id: z.string(),
  name: z.string(),
  url: z.url(),
  /** Whether it shows in the app switcher. */
  listed: z.boolean(),
  /** An update waits for an administrator's approval. */
  updatePending: z.boolean(),
  /** The version the core runs, for an app installed from the marketplace. */
  version: z.string().nullable(),
});

export type AppSearchResult = z.infer<typeof AppSearchResultSchema>;

/** Each kind's first results, and how many match in all. */
export const SearchResultsSchema = z.object({
  groups: z.array(
    z.discriminatedUnion('kind', [
      z.object({
        kind: z.literal('app'),
        total: z.number().int(),
        items: z.array(AppSearchResultSchema),
      }),
      z.object({
        kind: z.literal('account'),
        total: z.number().int(),
        items: z.array(AccountWithPermissionsSchema),
      }),
    ]),
  ),
});

export type SearchResults = z.infer<typeof SearchResultsSchema>;

export interface SearchRequest {
  /** Empty: every app and the accounts created last. */
  query: string;
  /** Narrows the search to one kind. */
  kind?: SearchKind;
}

export function fetchSearch({ query, kind }: SearchRequest, signal?: AbortSignal) {
  const params = new URLSearchParams();
  if (query) params.set('q', query);
  if (kind) params.set('kind', kind);
  const search = params.toString();
  const path = search ? `${CORE_SEARCH_PATH}?${search}` : CORE_SEARCH_PATH;
  return fetchJson(path, SearchResultsSchema, { signal });
}
