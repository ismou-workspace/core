import type { AttachableTypes, EntityCardData } from '@ismou-workspace/artemis-contracts';
import {
  CORE_API_PATHS,
  ENTITY_PARAMS,
  type Entity,
  type EntityCard,
  type EntityPointer,
  type EntityRef,
  type EntityTypeDefinition,
  entityTitleOf,
  entityTypeMessages,
  fillPath,
  fillView,
  formatPointer,
  type Locale,
} from '@ismou-workspace/contracts';
import { EntityCallError, type EntityGateway } from '../entities/entity.gateway';
import type { EntityCatalog, EntityCatalogService } from '../entities/entity-catalog';
import { occurrenceOf, occurrenceUrl } from './occurrence';
import { cardKeyOf, type ThingLink } from './thing-links';
import type { Thing, ThingRefRepository } from './thing-ref.repository';

/** How long a thing has to be read for its card. */
const READ_TIMEOUT_MS = 1_500;

export interface CardServiceOptions {
  refs: ThingRefRepository;
  entities: Pick<EntityGateway, 'read'>;
  catalog: Pick<EntityCatalogService, 'current'>;
  preferences: { of(accountId: string): { locale: Locale } };
  timeoutMs?: number;
}

/** A card as one answer asks for it: what it read of the thing is used again. */
export interface AnswerCards {
  /** Keeps a thing under its ref, and returns it. */
  ref(entity: Entity): string;
  /** Keeps a thing known by its address alone under its ref, and returns it. */
  name(thing: Thing): string;
  /** The thing of a ref, when the account was given it. */
  thing(ref: string): Thing | undefined;
  /** The card of a link; none for a ref the account wasn't given. */
  cardOf(link: ThingLink): Promise<EntityCardData | undefined>;
}

function pictureUrlOf(
  type: EntityTypeDefinition,
  entity: EntityRef,
  via: EntityPointer | null,
  operation: string,
): string | undefined {
  if (!Object.hasOwn(type.operations, operation)) return undefined;
  const path = fillPath(CORE_API_PATHS.entityOperation, {
    type: entity.type,
    providerId: entity.providerId,
    ownerId: entity.ownerId,
    entityId: entity.id,
    operation,
  });
  return via ? `${path}?${ENTITY_PARAMS.via}=${encodeURIComponent(formatPointer(via))}` : path;
}

const stateOf = (error: unknown) => {
  const status = error instanceof EntityCallError ? error.status : 0;
  if (status === 404 || status === 410) return 'gone';
  if (status === 401 || status === 403) return 'no-access';
  return 'unreachable';
};

/**
 * The cards of the things answers show: each read through the core, on behalf of the account, and
 * drawn by its type's view. A ref means something to the account it was given to alone.
 */
export function createCardService({
  refs,
  entities,
  catalog,
  preferences,
  timeoutMs = READ_TIMEOUT_MS,
}: CardServiceOptions) {
  async function catalogOf(accountId: string): Promise<EntityCatalog> {
    const current = await catalog.current(accountId, { accountId });
    return current === 'unavailable' ? { types: [], providers: [], implemented: [] } : current;
  }

  async function withinTime<T>(promise: Promise<T>): Promise<T> {
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => reject(new Error('The thing took too long to read.')), timeoutMs);
    });
    return Promise.race([promise, late]).finally(() => clearTimeout(timer));
  }

  async function cardOfThing(
    accountId: string,
    link: ThingLink,
    { entity, via }: Thing,
    known?: Entity,
  ): Promise<EntityCardData> {
    const { types, providers } = await catalogOf(accountId);
    const type = types.find(({ id }) => id === entity.type);
    const provider = providers.find(
      (entry) => entry.type === entity.type && entry.provider.id === entity.providerId,
    )?.provider;
    const { locale } = preferences.of(accountId);
    const messages = type && entityTypeMessages(type, locale);
    const typeLabel = messages?.name ?? entity.type;
    const base = {
      ref: link.ref,
      occurrence: link.occurrence,
      entity,
      via,
      providerName: provider?.name ?? entity.providerId,
    };
    // Nothing of a thing that isn't here is shown, its title included.
    const missing = (state: EntityCardData['state']): EntityCardData => ({
      ...base,
      card: { shape: 'plain', type: entity.type, typeLabel, title: '' },
      url: null,
      state,
    });
    if (!type) return missing('unreachable');
    let read: Entity;
    try {
      read =
        known ??
        (await withinTime(entities.read({ accountId }, entity, via)).then(
          (result) => result.entity,
        ));
    } catch (error) {
      return missing(stateOf(error));
    }
    let card: EntityCard = fillView(type.view, read.data, {
      type: type.id,
      typeLabel,
      ...(provider && {
        source: { id: provider.id, name: provider.name, icon: provider.iconUrl },
      }),
      texts: messages?.texts ?? {},
      title: entityTitleOf(type, read.data),
      locale,
      pictureUrl: (operation) => pictureUrlOf(type, entity, via, operation),
    });
    let url = read.url;
    if (link.occurrence) {
      card = occurrenceOf(card, link.occurrence);
      url = url && occurrenceUrl(url, link.occurrence);
    }
    return { ...base, card, url, state: 'here' };
  }

  return {
    /** The cards of one answer. */
    forAnswer(accountId: string): AnswerCards {
      const seen = new Map<string, Entity>();
      return {
        ref(entity) {
          const { type, providerId, ownerId, id, access } = entity;
          const ref = refs.save(accountId, {
            entity: { type, providerId, ownerId, id },
            via: access.via,
          });
          seen.set(ref, entity);
          return ref;
        },
        name: (thing) => refs.save(accountId, thing),
        thing: (ref) => refs.find(accountId, ref),
        async cardOf(link) {
          const thing = refs.find(accountId, link.ref);
          return thing && cardOfThing(accountId, link, thing, seen.get(link.ref));
        },
      };
    },

    /** The cards read again now; an unknown ref gives none. */
    async read(accountId: string, links: readonly ThingLink[]): Promise<EntityCardData[]> {
      const unique = [...new Map(links.map((link) => [cardKeyOf(link), link])).values()];
      const cards = await Promise.all(
        unique.map(async (link) => {
          const thing = refs.find(accountId, link.ref);
          return thing && cardOfThing(accountId, link, thing);
        }),
      );
      return cards.filter((card) => card !== undefined);
    },

    /** The types the attach menu offers, one for each app providing it. */
    async attachableTypes(accountId: string): Promise<AttachableTypes['types']> {
      const { types, providers } = await catalogOf(accountId);
      const { locale } = preferences.of(accountId);
      return providers.flatMap(({ type: typeId, provider }) => {
        const type = types.find(({ id }) => id === typeId);
        if (!type || !provider.consented) return [];
        const messages = entityTypeMessages(type, locale);
        return [
          {
            id: type.id,
            name: messages.name,
            plural: messages.plural,
            appId: provider.id,
            appName: provider.name,
            iconUrl: provider.iconUrl,
            shape: type.view?.shape ?? 'plain',
            files: type.file !== undefined,
          },
        ];
      });
    },

    forget(accountId: string): void {
      refs.deleteByAccount(accountId);
    },
  };
}

export type CardService = ReturnType<typeof createCardService>;
