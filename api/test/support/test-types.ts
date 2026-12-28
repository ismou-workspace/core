import { defineEntityType, type EntityTypeDefinition } from '@ismou-workspace/contracts';
import { z } from 'zod';

/*
 * Small entity types of the core's tests: folders of notes. The core never imports a real type
 * package; these stand for any.
 */

const messages = (
  name: string,
  plural: string,
  permissions: string[],
  {
    kinds = {},
    actions = {},
    tools = {},
  }: {
    kinds?: Record<string, string>;
    actions?: Record<string, string>;
    tools?: Record<string, { name: string; done: string }>;
  } = {},
) => ({
  en: {
    name,
    plural,
    permissions: Object.fromEntries(
      permissions.map((permission) => [
        permission,
        { label: `${permission} ${plural.toLowerCase()}`, description: '' },
      ]),
    ),
    operations: {},
    kinds,
    actions,
    tools,
  },
});

export const FOLDER_TYPE: EntityTypeDefinition = defineEntityType({
  id: 'notes.folder',
  version: 1,
  parent: null,
  titleFields: ['name'],
  searchable: true,
  data: z.object({ name: z.string() }),
  permissions: { read: null, write: 'read', share: 'read' },
  operations: { list: 'read', read: 'read', create: 'write', update: 'write', delete: 'write' },
  messages: messages('Folder', 'Folders', ['read', 'write', 'share']),
});

/**
 * Notes live in folders; `attachment` and `summary` are their own operations. A note is `plain`
 * or `rich`: other apps `open` it (a page) or `preview` it (their server answers a picture).
 */
export const NOTE_TYPE: EntityTypeDefinition = defineEntityType({
  id: 'notes.note',
  version: 1,
  parent: 'notes.folder',
  titleFields: ['title'],
  searchable: true,
  data: z.object({ title: z.string() }),
  permissions: { read: null, write: 'read', share: 'read' },
  operations: {
    list: 'read',
    read: 'read',
    create: 'write',
    update: 'write',
    delete: 'write',
    attachment: 'read',
    summary: 'read',
    archive: 'write',
    stream: 'read',
  },
  kinds: ['plain', 'rich'],
  actions: {
    open: { permission: 'read', target: 'page' },
    preview: { permission: 'read', target: 'server' },
  },
  tools: {
    rename: {
      description: 'Renames a note.',
      input: z.strictObject({ title: z.string() }),
      permission: 'write',
      target: 'entity',
      effect: 'change',
    },
    add: {
      description: 'Adds a note to a folder.',
      input: z.strictObject({ title: z.string() }),
      permission: 'write',
      target: 'parent',
      effect: 'change',
      files: { min: 0, max: 2 },
    },
    jot: {
      description: 'Writes a note down.',
      input: z.strictObject({ title: z.string() }),
      permission: 'write',
      target: 'none',
      effect: 'change',
    },
  },
  messages: messages('Note', 'Notes', ['read', 'write', 'share'], {
    kinds: { plain: 'Plain note', rich: 'Rich note' },
    actions: { open: 'Open with {app}', preview: 'Preview with {app}' },
    tools: {
      rename: { name: 'Rename notes', done: 'Renamed “{title}”' },
      add: { name: 'Add notes', done: 'Added “{title}”' },
      jot: { name: 'Write notes', done: 'Wrote “{title}”' },
    },
  }),
});

export const NOTE_TYPES = [FOLDER_TYPE, NOTE_TYPE];

/** Every permission of both types: what an app providing and using them asks for. */
export const NOTE_PERMISSIONS = [
  'notes.folder:read',
  'notes.folder:write',
  'notes.folder:share',
  'notes.note:read',
  'notes.note:write',
  'notes.note:share',
] as const;
