import { setTimeout as delay } from 'node:timers/promises';
import type { ProviderCall, Providers, TypeProvider } from '@ismou-workspace/app-server';
import type { EntityPointer, ProviderEntity, ProviderPlace } from '@ismou-workspace/contracts';
import { NeedsError } from '@ismou-workspace/server-kit';
import { HTTPException } from 'hono/http-exception';
import { FOLDER_TYPE, NOTE_TYPE } from './test-types';

/** One entity a test provider stores. */
export interface StoredEntity {
  type: string;
  id: string;
  ownerId: string;
  parentId: string | null;
  data: Record<string, unknown>;
  place?: string;
  writable?: boolean;
}

/** One call the core made to a test provider. */
export interface RecordedCall extends ProviderCall {
  type: string;
  operation: string;
  entityId?: string;
  params?: Record<string, string>;
}

const PARENT_TYPES: Record<string, string | null> = {
  // A test may declare folders that nest.
  [FOLDER_TYPE.id]: FOLDER_TYPE.id,
  [NOTE_TYPE.id]: NOTE_TYPE.parent,
};

/**
 * Folders and notes kept in memory, as a provider app stores them: for the call's owner only,
 * within the call's shared entity. Records every call, and fails on demand.
 */
export function createMemoryProviders() {
  const entities: StoredEntity[] = [];
  const calls: RecordedCall[] = [];
  let nextId = 1;
  /** A status the next calls answer with, instead of serving them. */
  let failure: number | undefined;
  /** What the provider says of the owner's own: whether it writes, and its places. */
  const source: { writable: boolean; places: ProviderPlace[]; delayMs: number } = {
    writable: true,
    places: [],
    /** How long a list takes. */
    delayMs: 0,
  };

  const find = (ownerId: string, type: string, id: string) =>
    entities.find(
      (entity) => entity.ownerId === ownerId && entity.type === type && entity.id === id,
    );

  /** Whether the owner's entity lies within `ancestor` (itself, or a descendant of it). */
  function isWithin(ownerId: string, type: string, id: string, ancestor: EntityPointer): boolean {
    let current = find(ownerId, type, id);
    while (current) {
      if (current.type === ancestor.type && current.id === ancestor.id) return true;
      const parentType = PARENT_TYPES[current.type];
      current =
        parentType && current.parentId ? find(ownerId, parentType, current.parentId) : undefined;
    }
    return false;
  }

  const toProviderEntity = ({
    id,
    parentId,
    data,
    place,
    writable,
  }: StoredEntity): ProviderEntity => ({
    id,
    parentId,
    url: null,
    createdAt: null,
    updatedAt: null,
    data,
    ...(place !== undefined && { place }),
    ...(writable !== undefined && { writable }),
  });

  function record(call: ProviderCall, type: string, operation: string, extra = {}) {
    calls.push({ ...call, type, operation, ...extra });
    if (failure) throw new HTTPException(failure as 500, { message: `Failing with ${failure}.` });
  }

  function provider(type: string): TypeProvider {
    const get = (call: ProviderCall, entityId: string) => {
      const entity = find(call.ownerId, type, entityId);
      if (!entity) throw new HTTPException(404, { message: 'Not found.' });
      return entity;
    };
    return {
      async list(call, params) {
        record(call, type, 'list', { params });
        await delay(source.delayMs);
        return entities
          .filter(
            (entity) =>
              entity.type === type &&
              entity.ownerId === call.ownerId &&
              (!call.within || isWithin(call.ownerId, type, entity.id, call.within)),
          )
          .map(toProviderEntity);
      },
      async read(call, entityId) {
        record(call, type, 'read', { entityId });
        return toProviderEntity(get(call, entityId));
      },
      async create(call, parentId, input) {
        record(call, type, 'create');
        const data = (await input.json()) as Record<string, unknown>;
        if (typeof data.invalid === 'string') {
          throw new HTTPException(422, { message: data.invalid });
        }
        const entity = { type, id: `${type}-${nextId++}`, ownerId: call.ownerId, parentId, data };
        entities.push(entity);
        return toProviderEntity(entity);
      },
      async update(call, entityId, { parentId, input }) {
        record(call, type, 'update', { entityId });
        const entity = get(call, entityId);
        const parentType = PARENT_TYPES[type];
        if (parentId !== undefined && parentType && !find(call.ownerId, parentType, parentId)) {
          throw new HTTPException(404, { message: 'No such parent.' });
        }
        if (parentId !== undefined) entity.parentId = parentId;
        if (input) entity.data = { ...entity.data, ...((await input.json()) as object) };
        return toProviderEntity(entity);
      },
      async delete(call, entityId) {
        record(call, type, 'delete', { entityId });
        const entity = get(call, entityId);
        entities.splice(entities.indexOf(entity), 1);
      },
      writable: () => source.writable,
      places: () => source.places,
      async contains(call, ancestor, entityId) {
        return isWithin(call.ownerId, type, entityId, ancestor);
      },
    };
  }

  const providers: Providers = {
    [FOLDER_TYPE.id]: provider(FOLDER_TYPE.id),
    [NOTE_TYPE.id]: {
      ...provider(NOTE_TYPE.id),
      tools: {
        async rename(call, { entityId = '', input, confirmed }) {
          record(call, NOTE_TYPE.id, 'rename', { entityId });
          // Renaming to "gone" loses the old title for good: the person is asked first.
          if (input.title === 'gone' && !confirmed) {
            throw new NeedsError('destroy', 'This loses the note’s title.');
          }
          const entity = find(call.ownerId, NOTE_TYPE.id, entityId);
          if (!entity) throw new HTTPException(404, { message: 'Not found.' });
          const before = entity.data.title as string;
          entity.data = { title: input.title };
          return {
            entity: toProviderEntity(entity),
            undo: { tool: 'rename', entity: entityId, input: { title: before } },
          };
        },
        async add(call, { parentId, input, files }) {
          record(call, NOTE_TYPE.id, 'add', { params: { parentId: parentId ?? '' } });
          const entity = {
            type: NOTE_TYPE.id,
            id: `${NOTE_TYPE.id}-${nextId++}`,
            ownerId: call.ownerId,
            parentId: parentId ?? null,
            data: { title: input.title },
          };
          entities.push(entity);
          const names = await Promise.all(
            files.map(async (file) => `${file.name}: ${await file.text()}`),
          );
          return {
            entity: toProviderEntity(entity),
            ...(names.length && { message: names.join(', ') }),
          };
        },
        async jot(call) {
          record(call, NOTE_TYPE.id, 'jot');
          return {};
        },
      },
      operations: {
        // A sound, a part of it when asked.
        async stream(call, entityId, request) {
          record(call, NOTE_TYPE.id, 'stream', { entityId });
          const sound = 'abcdefghij';
          const range = request.headers.get('range');
          if (!range) return new Response(sound, { headers: { 'accept-ranges': 'bytes' } });
          const start = Number(/^bytes=(\d+)-/.exec(range)?.[1]);
          if (start >= sound.length) {
            return new Response(null, {
              status: 416,
              headers: { 'content-range': `bytes */${sound.length}` },
            });
          }
          return new Response(sound.slice(start), {
            status: 206,
            headers: {
              'accept-ranges': 'bytes',
              'content-range': `bytes ${start}-${sound.length - 1}/${sound.length}`,
              etag: '"sound"',
            },
          });
        },
        // A file whose content could run, were it not served inert.
        async attachment(call, entityId) {
          record(call, NOTE_TYPE.id, 'attachment', { entityId });
          return new Response('<script>alert(1)</script>', {
            status: 200,
            headers: {
              'content-type': 'text/html',
              'content-disposition': 'attachment; filename="note.html"',
              'cache-control': 'private, max-age=60',
              'x-provider-secret': 'never passed on',
            },
          });
        },
        async summary(call, entityId, request) {
          record(call, NOTE_TYPE.id, 'summary', { entityId });
          const url = new URL(request.url);
          return Response.json({
            entityId,
            method: request.method,
            words: url.searchParams.get('words'),
            via: url.searchParams.get('via'),
          });
        },
      },
    },
  };

  return {
    providers,
    entities,
    calls,
    source,
    /** Stores an entity directly, as the app's own users would. */
    seed(entity: Omit<StoredEntity, 'id'> & { id?: string }): StoredEntity {
      const stored = { ...entity, id: entity.id ?? `${entity.type}-${nextId++}` };
      entities.push(stored);
      return stored;
    },
    /** Makes every next call answer `status` (`undefined`: serve them again). */
    failWith(status: number | undefined) {
      failure = status;
    },
  };
}

export type MemoryProviders = ReturnType<typeof createMemoryProviders>;
