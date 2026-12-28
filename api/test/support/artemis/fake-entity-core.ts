import {
  CORE_API_PATHS,
  defineEntityType,
  type Entity,
  type EntityTypeDefinition,
  type EntityTypeProvider,
  type ProviderSummary,
} from '@ismou-workspace/contracts';
import { Hono } from 'hono';
import { z } from 'zod';
import type { EntityToolCall, EntityToolOutcome } from '../../../src/modules/artemis/platform';

const permissionMessages = (label: string) => ({ label, description: label });

const messagesOf = (name: string, plural: string) => ({
  name,
  plural,
  permissions: {
    read: permissionMessages('See'),
    write: permissionMessages('Change'),
    send: permissionMessages('Send'),
    share: permissionMessages('Share'),
  },
  operations: {},
});

const toolMessages = (name: string, done: string) => ({ name, done });

/** The events again, with tools: one that changes them, one that bins them. */
export const EVENT_TOOLS_TYPE: EntityTypeDefinition = defineEntityType({
  id: 'calendar.event',
  version: 1,
  parent: null,
  titleFields: ['title'],
  data: z.object({ title: z.string(), start: z.string(), end: z.string() }),
  permissions: { read: null, write: 'read', share: 'write' },
  operations: { list: 'read', read: 'read' },
  view: {
    shape: 'event',
    title: { field: 'title' },
    start: { field: 'start' },
    end: { field: 'end' },
  },
  tools: {
    reschedule: {
      description: 'Move an event.',
      input: z.object({ start: z.string(), end: z.string().optional() }),
      permission: 'write',
      target: 'entity',
      effect: 'change',
      preview: { shape: 'event', start: { field: 'start' } },
    },
    cancel: {
      description: 'Cancel an event.',
      input: z.object({}),
      permission: 'write',
      target: 'entity',
      effect: 'trash',
    },
    destroy: {
      description: 'Delete an event for good.',
      input: z.object({}),
      permission: 'write',
      target: 'entity',
      effect: 'destroy',
    },
  },
  messages: {
    en: {
      ...messagesOf('Event', 'Events'),
      tools: {
        reschedule: toolMessages('Move events', 'Moved “{title}”'),
        cancel: toolMessages('Cancel events', 'Cancelled “{title}”'),
        destroy: toolMessages('Delete events', 'Deleted “{title}”'),
      },
      fields: { start: 'Starts' },
    },
  },
});

const MailInputSchema = z.object({
  to: z.array(z.string()),
  subject: z.string(),
  text: z.string(),
});

/** Messages: sending, forwarding, keeping a draft. */
export const MAIL_TYPE: EntityTypeDefinition = defineEntityType({
  id: 'mail.message',
  version: 1,
  parent: null,
  titleFields: ['subject'],
  data: z.object({ subject: z.string(), from: z.string(), text: z.string(), date: z.string() }),
  permissions: { read: null, write: 'read', send: 'write', share: 'write' },
  operations: { list: 'read', read: 'read' },
  view: {
    shape: 'message',
    from: { field: 'from' },
    subject: { field: 'subject' },
    excerpt: { field: 'text' },
    date: { field: 'date' },
  },
  tools: {
    send: {
      description: 'Send an email.',
      input: MailInputSchema,
      permission: 'send',
      target: 'none',
      effect: 'send',
      preview: { shape: 'message', subject: { field: 'subject' }, excerpt: { field: 'text' } },
      files: { min: 0, max: 3 },
      editWith: 'write_draft',
    },
    write_draft: {
      description: 'Keep a draft.',
      input: MailInputSchema,
      permission: 'write',
      target: 'none',
      effect: 'change',
      files: { min: 0, max: 3 },
    },
  },
  messages: {
    en: {
      ...messagesOf('Message', 'Messages'),
      tools: {
        send: toolMessages('Send emails', 'Sent “{title}”'),
        write_draft: toolMessages('Write drafts', 'Drafted “{title}”'),
      },
      fields: { to: 'To' },
    },
  },
});

/** A calendar's events: no files. */
export const EVENT_TYPE: EntityTypeDefinition = defineEntityType({
  id: 'calendar.event',
  version: 1,
  parent: null,
  titleFields: ['title'],
  data: z.object({ title: z.string(), start: z.string(), end: z.string() }),
  permissions: { read: null, write: 'read', share: 'write' },
  operations: { list: 'read', read: 'read', create: 'write', update: 'write', delete: 'write' },
  messages: { en: messagesOf('Event', 'Events'), fr: messagesOf('Événement', 'Événements') },
});

/** A drive's items: files, their bytes read by `content`. */
export const ITEM_TYPE: EntityTypeDefinition = defineEntityType({
  id: 'drive.item',
  version: 1,
  parent: null,
  titleFields: ['name'],
  data: z.object({ name: z.string(), contentType: z.string(), size: z.number() }),
  permissions: { read: null, write: 'read', share: 'write' },
  operations: { list: 'read', read: 'read', content: 'read' },
  file: {
    operation: 'content',
    nameField: 'name',
    contentTypeField: 'contentType',
    sizeField: 'size',
  },
  messages: { en: messagesOf('Item', 'Items'), fr: messagesOf('Élément', 'Éléments') },
});

const providerOf = (id: string, name: string, type: EntityTypeDefinition): EntityTypeProvider => ({
  id,
  name,
  url: `http://localhost:4700/${id}`,
  iconUrl: `http://localhost:4700/${id}/icon.svg`,
  operations: Object.keys(type.operations),
  consented: true,
  external: false,
});

/** A call the fake core was sent. */
export interface EntityCall {
  method: string;
  path: string;
  search: string;
  body: unknown;
}

/**
 * The core's entities as Artemis reaches them, in memory: types, who provides them, the
 * entities (their files' bytes too), and every call made. A test changes `state` to have the
 * core refuse, a provider be unavailable, or a type be gone.
 */
export function createFakeEntityCore() {
  const state = {
    types: [EVENT_TYPE, ITEM_TYPE],
    providers: [
      { type: EVENT_TYPE.id, provider: providerOf('calendar', 'Calendar', EVENT_TYPE) },
      { type: ITEM_TYPE.id, provider: providerOf('drive', 'Drive', ITEM_TYPE) },
    ],
    entities: [] as Entity[],
    /** A file entity's bytes, by its id. */
    contents: new Map<string, { contentType: string; bytes: Uint8Array }>(),
    /** Providers answering nothing now: their entities are missing from lists. */
    unavailable: new Set<string>(),
    /** A status every entity call is refused with (`401` once signed out), or none. */
    refuse: undefined as { status: number; message: string } | undefined,
    calls: [] as EntityCall[],
    /** The types' tools run, as Artemis asked. */
    toolCalls: [] as EntityToolCall[],
    /** What a tool answers; done by default. */
    toolOutcome: undefined as
      | ((call: EntityToolCall) => EntityToolOutcome | Promise<EntityToolOutcome>)
      | undefined,
  };

  const callTool = async (_session: unknown, call: EntityToolCall): Promise<EntityToolOutcome> => {
    state.toolCalls.push(call);
    if (state.toolOutcome) return state.toolOutcome(call);
    const entity = state.entities.find(({ id }) => id === call.entity?.id);
    return {
      kind: 'done',
      result: {
        ...(entity && {
          entity,
          undo: { tool: call.tool, entity: entity.id, input: { undone: true } },
        }),
      },
    };
  };

  const implementedTools = () =>
    state.providers.map(({ type, provider }) => ({
      type,
      providerId: provider.id,
      tools: Object.keys(state.types.find(({ id }) => id === type)?.tools ?? {}),
    }));

  const summaryOf = (providerId: string, typeId: string): ProviderSummary => {
    const entry = state.providers.find(
      ({ type, provider }) => type === typeId && provider.id === providerId,
    );
    const provider = entry?.provider ?? providerOf(providerId, providerId, EVENT_TYPE);
    return {
      ...provider,
      available: !state.unavailable.has(providerId),
      active: true,
      writable: true,
    };
  };

  const find = (params: Record<string, string>) =>
    state.entities.find(
      (entity) =>
        entity.type === params.type &&
        entity.providerId === params.providerId &&
        entity.ownerId === params.ownerId &&
        entity.id === params.entityId,
    );

  const routes = new Hono()
    .use(async (context, next) => {
      const url = new URL(context.req.url);
      const body = context.req.header('content-type')?.includes('json')
        ? await context.req.raw.clone().json()
        : undefined;
      state.calls.push({
        method: context.req.method,
        path: url.pathname,
        search: url.search,
        body,
      });
      if (state.refuse && url.pathname.startsWith('/api/entit')) {
        return context.json(
          { error: { message: state.refuse.message } },
          state.refuse.status as 401,
        );
      }
      return next();
    })
    .get(CORE_API_PATHS.entityProviders, (context) => context.json({ providers: state.providers }))
    .get(CORE_API_PATHS.entityTypes, (context) => context.json({ types: state.types }))
    .get(CORE_API_PATHS.entities, (context) => {
      const type = context.req.param('type');
      const search = context.req.query('search')?.toLowerCase();
      const providers = state.providers
        .filter((entry) => entry.type === type)
        .map((entry) => summaryOf(entry.provider.id, type));
      const entities = state.entities.filter(
        (entity) =>
          entity.type === type &&
          !state.unavailable.has(entity.providerId) &&
          (!search || JSON.stringify(entity.data).toLowerCase().includes(search)),
      );
      return context.json({ providers, entities });
    })
    .get(CORE_API_PATHS.entityOperation, (context) => {
      const entity = find(context.req.param());
      const content = entity && state.contents.get(entity.id);
      if (!content) return context.json({ error: { message: 'No such entity.' } }, 404);
      return context.body(content.bytes.slice().buffer, 200, {
        'content-type': content.contentType,
      });
    })
    .get(CORE_API_PATHS.entity, (context) => {
      const entity = find(context.req.param());
      if (!entity) return context.json({ error: { message: 'No such entity.' } }, 404);
      return context.json({ provider: summaryOf(entity.providerId, entity.type), entity });
    })
    .patch(CORE_API_PATHS.entity, async (context) => {
      const entity = find(context.req.param());
      if (!entity) return context.json({ error: { message: 'No such entity.' } }, 404);
      entity.data = await context.req.json();
      return context.json({ provider: summaryOf(entity.providerId, entity.type), entity });
    })
    .delete(CORE_API_PATHS.entity, (context) => {
      const entity = find(context.req.param());
      if (!entity) return context.json({ error: { message: 'No such entity.' } }, 404);
      state.entities = state.entities.filter((each) => each !== entity);
      return context.body(null, 204);
    })
    .post(CORE_API_PATHS.entityOperation, (context) => {
      const { operation } = context.req.param();
      return context.json({ done: operation });
    })
    .post(CORE_API_PATHS.providerEntities, async (context) => {
      const { type, providerId } = context.req.param();
      const id = `created-${state.entities.length + 1}`;
      // A multipart creation uploads a file: its data describes it, its bytes are kept.
      let data: unknown;
      if (context.req.header('content-type')?.startsWith('multipart/')) {
        const file = (await context.req.formData()).get('file') as File;
        const bytes = new Uint8Array(await file.arrayBuffer());
        const contentType = file.type || 'application/octet-stream';
        state.contents.set(id, { contentType, bytes });
        data = { name: file.name, contentType, size: file.size };
      } else {
        data = await context.req.json();
      }
      const entity: Entity = {
        type,
        providerId,
        ownerId: 'owner',
        id,
        parent: null,
        url: null,
        createdAt: null,
        updatedAt: null,
        data,
        place: null,
        access: { permissions: ['read', 'write', 'share'], via: null },
      };
      state.entities.push(entity);
      return context.json({ provider: summaryOf(providerId, type), entity }, 201);
    });

  /** An entity the account owns, at `providerId`. */
  const add = (
    type: EntityTypeDefinition,
    providerId: string,
    ownerId: string,
    id: string,
    data: unknown,
  ): Entity => {
    const entity: Entity = {
      type: type.id,
      providerId,
      ownerId,
      id,
      parent: null,
      url: null,
      createdAt: null,
      updatedAt: null,
      data,
      place: null,
      access: { permissions: ['read', 'write', 'share'], via: null },
    };
    state.entities.push(entity);
    return entity;
  };

  return { state, routes, add, callTool, implementedTools };
}

export type FakeEntityCore = ReturnType<typeof createFakeEntityCore>;
