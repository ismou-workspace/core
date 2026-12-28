import type {
  EntityProviderList,
  EntityTypeDefinition,
  ProviderSummary,
} from '@ismou-workspace/contracts';
import type { Logger } from '@ismou-workspace/server-kit';
import type { AppSession, ImplementedTools } from '../platform';
import { EntityCallError, type EntityGateway } from './entity.gateway';

/** The entity types of the core, and who provides them to an account. */
export interface EntityCatalog {
  types: EntityTypeDefinition[];
  providers: CatalogProvider[];
  /** Which tools each app implements. */
  implemented: ImplementedTools[];
}

/** A provider of a type, with what its lists have told of the account's places there. */
export type CatalogProvider = EntityProviderList['providers'][number] & {
  listed?: Pick<ProviderSummary, 'active' | 'writable' | 'places'>;
};

export interface EntityCatalogServiceOptions {
  entities: Pick<EntityGateway, 'types' | 'providers'>;
  implementedTools: () => ImplementedTools[];
  logger: Logger;
}

/**
 * What each account can reach through the core, as last read, so a message never waits for the
 * core to be told of it: the one kept is given at once and read again behind, for the next message.
 * Kept in memory, a restart reads it anew. It only informs the assistant: its entity tools ask the
 * core itself, which checks every call.
 */
export function createEntityCatalogService({
  entities,
  implementedTools,
  logger,
}: EntityCatalogServiceOptions) {
  const kept = new Map<string, EntityCatalog>();
  /** What lists told of each account's providers, by account, then type and provider. */
  const listed = new Map<string, Map<string, CatalogProvider['listed']>>();
  const keyOf = (type: string, providerId: string) => `${type} ${providerId}`;

  const withListed = (accountId: string, catalog: EntityCatalog): EntityCatalog => ({
    ...catalog,
    providers: catalog.providers.map((entry) => {
      const told = listed.get(accountId)?.get(keyOf(entry.type, entry.provider.id));
      return told ? { ...entry, listed: told } : entry;
    }),
  });
  /** The reading under way for an account, one at a time. */
  const reading = new Map<string, Promise<EntityCatalog | 'unavailable'>>();

  function read(accountId: string, session: AppSession): Promise<EntityCatalog | 'unavailable'> {
    const under = reading.get(accountId);
    if (under) return under;
    const next: Promise<EntityCatalog | 'unavailable'> = Promise.all([
      entities.types(session),
      entities.providers(session),
    ])
      .then(([types, providers]) => {
        const catalog = { types, providers, implemented: implementedTools() };
        // Forgotten meanwhile: nothing of the account is kept again.
        if (reading.get(accountId) === next) kept.set(accountId, catalog);
        return catalog;
      })
      .catch((error: unknown) => {
        if (!(error instanceof EntityCallError)) throw error;
        logger.warn({ err: error }, 'The entity types could not be read.');
        return 'unavailable' as const;
      })
      .finally(() => {
        if (reading.get(accountId) === next) reading.delete(accountId);
      });
    reading.set(accountId, next);
    return next;
  }

  return {
    /** The one last read; read now when there is none, `'unavailable'` when the core refuses then. */
    current(accountId: string, session: AppSession): Promise<EntityCatalog | 'unavailable'> {
      const known = kept.get(accountId);
      const fresh = read(accountId, session);
      if (!known) {
        return fresh.then((read) => (read === 'unavailable' ? read : withListed(accountId, read)));
      }
      fresh.catch((error: unknown) => {
        logger.error({ err: error }, 'The entity types could not be read again.');
      });
      return Promise.resolve(withListed(accountId, known));
    },

    /** A list of a type said which of its providers are active, writable, and their places. */
    learn(accountId: string, type: string, providers: readonly ProviderSummary[]): void {
      const told = listed.get(accountId) ?? new Map<string, CatalogProvider['listed']>();
      for (const { id, active, writable, places, available } of providers) {
        // One that didn't answer says nothing of itself.
        if (available) told.set(keyOf(type, id), { active, writable, places });
      }
      listed.set(accountId, told);
    },

    forget(accountId: string): void {
      kept.delete(accountId);
      reading.delete(accountId);
      listed.delete(accountId);
    },
  };
}

export type EntityCatalogService = ReturnType<typeof createEntityCatalogService>;
