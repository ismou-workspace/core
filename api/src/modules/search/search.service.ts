import {
  appEndpointWith,
  type EntityTypeDefinition,
  typePermission,
} from '@ismou-workspace/contracts';
import type { SearchChunk, SearchQuery } from '@ismou-workspace/core-contracts';
import type { Logger } from '@ismou-workspace/server-kit';
import type { AppService } from '../apps/app.service';
import type { EntityService } from '../entities/entity.service';
import type { EntityCaller } from '../entities/entity-access.service';
import type { EntityTypeService } from '../entity-types/entity-type.service';

/** How long a provider has to answer a search: a late one is left out. */
export const SEARCH_PROVIDER_TIMEOUT_MS = 1_500;

/** The app id the core's own search calls providers as. */
const SEARCH_CLIENT_ID = 'core';

export interface SearchServiceOptions {
  entityTypes: Pick<EntityTypeService, 'byId'>;
  entityService: Pick<EntityService, 'reachableProviders' | 'searchProvider'>;
  appService: Pick<AppService, 'list'>;
  logger: Logger;
}

type Group = Extract<SearchChunk, { kind: 'start' }>['groups'][number];

/**
 * The search of everything: each provider of each `searchable` type the account reaches, asked
 * together, answered as each one does. The text goes to the providers and nowhere else.
 */
export function createSearchService({
  entityTypes,
  entityService,
  appService,
  logger,
}: SearchServiceOptions) {
  /** The groups to search, the host app's first, the others in the apps' order. */
  function groupsFor(caller: EntityCaller, { q, app: host, type: only }: SearchQuery) {
    const apps = appService.list();
    const groups: { group: Group; type: EntityTypeDefinition; order: number; hosted: boolean }[] =
      [];
    for (const type of entityTypes.byId().values()) {
      if (!type.searchable || (only !== undefined && type.id !== only)) continue;
      const providing = apps.filter((app) => app.provides[type.id]);
      // A source's bridge never names a group: an app of the platform does, if one provides it.
      const named =
        providing.find((app) => app.listed && app.settings?.place !== 'sources') ??
        providing.find((app) => app.settings?.place !== 'sources') ??
        providing[0];
      const providers = entityService.reachableProviders(caller, type.id);
      if (!named || !providers.length) continue;
      groups.push({
        type,
        order: apps.indexOf(providing[0] ?? named),
        hosted: host !== undefined && providing.some((app) => app.id === host),
        group: {
          type: type.id,
          app: {
            id: named.id,
            name: named.name,
            iconUrl: named.iconUrl,
            searchUrl: named.search ? appEndpointWith(named.url, named.search, 'q', q) : null,
          },
          providers,
        },
      });
    }
    return groups.sort(
      (left, right) => Number(right.hosted) - Number(left.hosted) || left.order - right.order,
    );
  }

  /** What one provider found of one type. */
  async function ask(
    caller: EntityCaller,
    type: string,
    providerId: string,
    { q, limit }: SearchQuery,
    signal: AbortSignal,
  ): Promise<SearchChunk[]> {
    const failed = (reason: 'timeout' | 'error'): SearchChunk => ({
      kind: 'failed',
      type,
      providerId,
      reason,
    });
    try {
      // One more than shown: whether there are more.
      const { provider, entities, failure } = await entityService.searchProvider(
        caller,
        type,
        providerId,
        { search: q, limit: limit + 1, signal, timeoutMs: SEARCH_PROVIDER_TIMEOUT_MS },
      );
      const results: SearchChunk = {
        kind: 'results',
        type,
        provider,
        entities: entities.slice(0, limit),
        more: entities.length > limit,
      };
      if (!failure) return [results];
      const reason = failed(failure === 'timeout' ? 'timeout' : 'error');
      // What a share still answered is shown, and the failure said.
      return entities.length ? [results, reason] : [reason];
    } catch (error) {
      // The message may quote the request: only what failed is logged.
      logger.warn(
        { type, providerId, errorName: (error as Error).name },
        'A provider could not be searched',
      );
      return [failed('error')];
    }
  }

  return {
    /** The chunks of the answer, each provider's as it comes; `signal` ends every call. */
    async *search(
      accountId: string,
      query: SearchQuery,
      signal: AbortSignal,
    ): AsyncGenerator<SearchChunk> {
      const caller: EntityCaller = {
        accountId,
        appId: SEARCH_CLIENT_ID,
        scope: [...entityTypes.byId().values()].map((type) =>
          typePermission(type.id, type.operations.list ?? 'read'),
        ),
      };
      const found = groupsFor(caller, query);
      yield {
        kind: 'start',
        types: found.map(({ type }) => type),
        groups: found.map(({ group }) => group),
      };

      const pending = new Map(
        found
          .flatMap(({ group }) => group.providers.map((providerId) => [group.type, providerId]))
          .map(([type = '', providerId = ''], index) => [
            index,
            ask(caller, type, providerId, query, signal).then((chunks) => ({ index, chunks })),
          ]),
      );
      while (pending.size) {
        const { index, chunks } = await Promise.race(pending.values());
        pending.delete(index);
        yield* chunks;
      }
      yield { kind: 'end' };
    },
  };
}

export type SearchService = ReturnType<typeof createSearchService>;
