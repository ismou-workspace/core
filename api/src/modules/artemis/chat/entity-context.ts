import type { TurnPage } from '@ismou-workspace/artemis-contracts';
import {
  type EntityProviderList,
  type EntityTypeDefinition,
  typePermission,
} from '@ismou-workspace/contracts';
import { thingRefOf } from '../cards/entity-reference';

/** An entity type the person reaches, as the system context tells it. */
export interface EntityTypeEntry {
  id: string;
  name: string;
  plural: string;
  parent: string | undefined;
  /** Its entities may be files. */
  file: boolean;
  /** Each provider, as `Name (id)`, with `shared only` when the person didn't consent to it. */
  providers: string[];
}

/**
 * The types the person reaches: those having a provider they consented to and whose `read` they
 * granted, each with its names, parent and providers (those they didn't consent to hold only what is shared with them).
 */
export function entityTypeEntries(
  types: readonly EntityTypeDefinition[],
  providers: EntityProviderList['providers'],
  granted: readonly string[],
): EntityTypeEntry[] {
  const holds = (type: EntityTypeDefinition, permission: string) =>
    granted.includes(typePermission(type.id, permission));
  return types.flatMap((type) => {
    const ofType = providers.filter((entry) => entry.type === type.id);
    if (!holds(type, 'read') || !ofType.some(({ provider }) => provider.consented)) return [];
    const messages = type.messages.en;
    return [
      {
        id: type.id,
        name: messages?.name ?? type.id,
        plural: messages?.plural ?? type.id,
        parent: type.parent ?? undefined,
        file: Boolean(type.file),
        providers: ofType.map(({ provider }) =>
          provider.consented
            ? `${provider.name} (${provider.id})`
            : `${provider.name} (${provider.id}, shared only)`,
        ),
      },
    ];
  });
}

/** The page a message was written from: its app, and what it shows (as data). */
export interface PageEntry {
  app: string;
  url: string;
  title: string;
  /** What the page shows: its description, its entities and its actions. */
  data: Record<string, unknown>;
}

/** The page the message was written from, in the bar. */
export function pageEntry(page: TurnPage): PageEntry {
  const { host, context } = page;
  return {
    app: host.name,
    url: host.url,
    title: context.title,
    data: {
      ...(context.description && { description: context.description }),
      entities: context.entities.map((entity) => ({
        ref: thingRefOf(entity),
        type: entity.type,
        title: entity.title,
        selected: entity.selected,
      })),
      actions: context.actions.map(({ name, description, inputSchema }) => ({
        name,
        description,
        inputSchema,
      })),
    },
  };
}
