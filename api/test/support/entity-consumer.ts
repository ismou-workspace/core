import {
  type AppManifestDeclaration,
  CORE_API_PATHS,
  ENTITY_PARAMS,
  type EntityPointer,
  fillPath,
  formatOwnedId,
  formatPointer,
  type ShareInput,
} from '@ismou-workspace/contracts';
import type { TestBrowser } from '@ismou-workspace/test-kit';
import { createMemoryProviders, type MemoryProviders } from './memory-providers';
import { startTestApp, type TestApp } from './test-app';
import { enrollApp, type TestCore } from './test-core';
import { NOTE_PERMISSIONS, NOTE_TYPES } from './test-types';

/** An app providing and using folders and notes. */
export const providerManifest = (id: string, name: string): AppManifestDeclaration => ({
  id,
  name,
  permissions: ['account:read', 'directory:read', ...NOTE_PERMISSIONS],
  types: NOTE_TYPES,
});

export interface ProviderApp {
  app: TestApp;
  store: MemoryProviders;
}

/** Starts and enrolls an app storing folders and notes in memory. */
export async function startProviderApp(
  core: TestCore,
  admin: TestBrowser,
  id: string,
  name: string,
  more: Partial<AppManifestDeclaration> = {},
): Promise<ProviderApp> {
  const store = createMemoryProviders();
  const app = await startTestApp(core.url, {
    manifest: { ...providerManifest(id, name), ...more },
    providers: store.providers,
  });
  await enrollApp(core, admin, app);
  return { app, store };
}

/** Where one entity is: its type, provider, owner and id. */
export interface EntityAddress {
  type: string;
  providerId: string;
  ownerId: string;
  id: string;
}

export interface CallOptions {
  via?: EntityPointer;
  query?: Record<string, string>;
  body?: unknown;
  headers?: Record<string, string>;
}

/**
 * An app's server calling the core's entities for one account, with the account's access token
 * (as its relay does for its web client).
 */
export function consumerOf(core: TestCore, app: TestApp, accountId: string) {
  const token = app.accessTokenOf(accountId);

  function send(method: string, path: string, { via, query, body, headers }: CallOptions = {}) {
    const params = new URLSearchParams(query);
    if (via) params.set(ENTITY_PARAMS.via, formatPointer(via));
    const search = params.size ? `?${params}` : '';
    return fetch(`${core.api(path)}${search}`, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        ...(body !== undefined && { 'content-type': 'application/json' }),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }

  const entityPath = ({ type, providerId, ownerId, id }: EntityAddress) =>
    fillPath(CORE_API_PATHS.entity, { type, providerId, ownerId, entityId: id });

  return {
    token,
    send,
    list: (type: string, query?: Record<string, string>) =>
      send('GET', fillPath(CORE_API_PATHS.entities, { type }), { query }),
    create: (
      type: string,
      providerId: string,
      body: unknown,
      options: { parent?: { ownerId: string; id: string }; via?: EntityPointer } = {},
    ) =>
      send('POST', fillPath(CORE_API_PATHS.providerEntities, { type, providerId }), {
        body,
        via: options.via,
        query: options.parent ? { [ENTITY_PARAMS.parent]: formatOwnedId(options.parent) } : {},
      }),
    read: (entity: EntityAddress, via?: EntityPointer) => send('GET', entityPath(entity), { via }),
    update: (
      entity: EntityAddress,
      body: unknown,
      options: { parent?: string; via?: EntityPointer } = {},
    ) =>
      send('PATCH', entityPath(entity), {
        body,
        via: options.via,
        query: options.parent ? { [ENTITY_PARAMS.parent]: options.parent } : {},
      }),
    delete: (entity: EntityAddress, via?: EntityPointer) =>
      send('DELETE', entityPath(entity), { via }),
    operation: (
      entity: EntityAddress,
      operation: string,
      method = 'GET',
      options: CallOptions = {},
    ) =>
      send(
        method,
        fillPath(CORE_API_PATHS.entityOperation, {
          type: entity.type,
          providerId: entity.providerId,
          ownerId: entity.ownerId,
          entityId: entity.id,
          operation,
        }),
        options,
      ),
    shares: (entity: EntityAddress, via?: EntityPointer) =>
      send(
        'GET',
        fillPath(CORE_API_PATHS.entityShares, {
          type: entity.type,
          providerId: entity.providerId,
          ownerId: entity.ownerId,
          entityId: entity.id,
        }),
        { via },
      ),
    share: (entity: EntityAddress, accountId: string, input: ShareInput, via?: EntityPointer) =>
      send('PUT', sharePath(entity, accountId), { body: input, via }),
    unshare: (entity: EntityAddress, accountId: string, via?: EntityPointer) =>
      send('DELETE', sharePath(entity, accountId), { via }),
  };
}

const sharePath = ({ type, providerId, ownerId, id }: EntityAddress, accountId: string) =>
  fillPath(CORE_API_PATHS.entityShare, { type, providerId, ownerId, entityId: id, accountId });

export type Consumer = ReturnType<typeof consumerOf>;
