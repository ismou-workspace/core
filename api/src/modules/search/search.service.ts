import type { AccountWithPermissions, EnrolledApp } from '@ismou-workspace/core-contracts';
import type { AccountRepository } from '../accounts/account.repository';
import type { AppService } from '../apps/app.service';
import type { InstallationRepository } from '../marketplace/installation.repository';

/** What the core's search looks into, in the order its groups come. */
export const SEARCH_KINDS = ['app', 'account'] as const;

export type SearchKind = (typeof SEARCH_KINDS)[number];

/** Results of each kind while the search shows every kind. */
export const SEARCH_PREVIEW_LIMIT = 5;
/** Results of the one kind a search is narrowed to (and every app with no query: they are few). */
export const SEARCH_KIND_LIMIT = 50;

/** An enrolled app found: what the palette shows of it. */
export interface AppSearchResult {
  id: string;
  name: string;
  url: string;
  /** Whether it shows in the app switcher. */
  listed: boolean;
  /** An update waits for an administrator's approval. */
  updatePending: boolean;
  /** The version the core runs, for an app installed from the marketplace. */
  version: string | null;
}

export type SearchGroup =
  | { kind: 'app'; total: number; items: AppSearchResult[] }
  | { kind: 'account'; total: number; items: AccountWithPermissions[] };

/** `GET /api/search` (the convention's shape): each kind's first results and how many match. */
export interface SearchResults {
  groups: SearchGroup[];
}

export interface SearchRequest {
  /** Trimmed; empty: what administrators likely look for (the apps, the accounts created last). */
  query: string;
  /** Narrows the search to one kind. */
  kind?: SearchKind;
  /** The kinds the account may read: the others are left out. */
  allowed: readonly SearchKind[];
}

export interface SearchServiceOptions {
  apps: Pick<AppService, 'list'>;
  accounts: Pick<AccountRepository, 'count' | 'listWithPermissions' | 'listRecentWithPermissions'>;
  installations: Pick<InstallationRepository, 'list'>;
}

/** A text compared the way people type it: lower case, without accents. */
function fold(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

/** Whether every word of the query appears in one of the fields. */
function matches(words: readonly string[], fields: readonly string[]): boolean {
  const haystack = fold(fields.join('\n'));
  return words.every((word) => haystack.includes(word));
}

/** What matches, those matched by their name first, each part in its own order. */
function rank<T>(
  items: readonly T[],
  words: readonly string[],
  name: (item: T) => string,
  fields: (item: T) => string[],
): T[] {
  const found = items.filter((item) => matches(words, fields(item)));
  const byName = (item: T) => matches(words, [name(item)]);
  return [...found.filter(byName), ...found.filter((item) => !byName(item))];
}

/**
 * The search across Admin: the enrolled apps (by name, id or address) and the accounts (by name
 * or email), compared without case nor accents. With no query, every app and the accounts
 * created last.
 */
export function createSearchService({ apps, accounts, installations }: SearchServiceOptions) {
  function searchApps(words: readonly string[], limit: number): SearchGroup {
    const versions = new Map(
      installations.list().map(({ appId, package: appPackage }) => [appId, appPackage.version]),
    );
    const found = rank(
      apps.list(),
      words,
      (app) => app.name,
      (app) => [app.name, app.id, app.url],
    );
    return {
      kind: 'app',
      total: found.length,
      items: found.slice(0, limit).map((app: EnrolledApp) => ({
        id: app.id,
        name: app.name,
        url: app.url,
        listed: app.listed,
        updatePending: app.pendingUpdate !== null,
        version: versions.get(app.id) ?? null,
      })),
    };
  }

  function searchAccounts(words: readonly string[], limit: number): SearchGroup {
    if (words.length === 0) {
      return {
        kind: 'account',
        total: accounts.count(),
        items: accounts.listRecentWithPermissions(limit),
      };
    }
    const found = rank(
      accounts.listWithPermissions(),
      words,
      ({ account }) => account.name,
      ({ account }) => [account.name, account.email],
    );
    return { kind: 'account', total: found.length, items: found.slice(0, limit) };
  }

  return {
    search({ query, kind, allowed }: SearchRequest): SearchResults {
      const words = fold(query).split(/\s+/).filter(Boolean);
      const kinds = SEARCH_KINDS.filter(
        (candidate) => allowed.includes(candidate) && (kind === undefined || kind === candidate),
      );
      const limit = kind ? SEARCH_KIND_LIMIT : SEARCH_PREVIEW_LIMIT;
      return {
        groups: kinds.map((candidate) =>
          candidate === 'app'
            ? // With no query, every app: there are few, and they are what Admin is about.
              searchApps(words, words.length === 0 ? SEARCH_KIND_LIMIT : limit)
            : searchAccounts(words, limit),
        ),
      };
    },
  };
}

export type SearchService = ReturnType<typeof createSearchService>;
