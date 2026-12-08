import {
  CORE_API_PATHS,
  CORE_PERMISSIONS,
  type EntityTypeDefinition,
  type Launcher,
} from '@ismou-workspace/contracts';
import { type AccountWithPermissions, CORE_WEB_API_PATHS } from '@ismou-workspace/core-contracts';
import type { StubbedRoutes } from '@ismou-workspace/web-kit/testing';

export const ADMINISTRATOR: AccountWithPermissions = {
  account: {
    id: '0b5f1a8e-3c4d-4e6f-8a9b-1c2d3e4f5a6b',
    email: 'ada@example.com',
    name: 'Ada Lovelace',
    avatar: { kind: 'generated', seed: '7d9e2c41-5b3a-4f8e-9c1d-2a3b4c5d6e7f' },
  },
  permissions: [...CORE_PERMISSIONS],
};

export const MEMBER: AccountWithPermissions = {
  account: {
    id: '1c6e2b9f-4d5e-4f70-9bac-2d3e4f5a6b7c',
    email: 'alan@example.com',
    name: 'Alan Turing',
    avatar: { kind: 'generated', seed: '8e0f3d52-6c4b-4a9f-8d2e-3b4c5d6e7f80' },
  },
  permissions: ['account:read', 'account:write', 'directory:read'],
};

/** An entity type as an app's manifest brings it, translated in English and French. */
export const EVENT_TYPE: EntityTypeDefinition = {
  id: 'calendar.event',
  version: 2,
  parent: null,
  titleFields: ['title'],
  schema: { type: 'object' },
  permissions: { read: null, write: 'read', share: 'read' },
  operations: {
    list: 'read',
    read: 'read',
    create: 'write',
    update: 'write',
    delete: 'write',
    'delete-occurrence': 'write',
  },
  kinds: [],
  actions: {},
  messages: {
    en: {
      name: 'Event',
      plural: 'Events',
      permissions: {
        read: { label: 'View events', description: 'See events and who takes part.' },
        write: { label: 'Edit events', description: 'Create, change and delete events.' },
        share: { label: 'Share events', description: 'Give other people access to events.' },
      },
      operations: {
        list: 'List events',
        create: 'Create events',
        'delete-occurrence': 'Delete one occurrence',
      },
      kinds: {},
      actions: {},
    },
    fr: {
      name: 'Événement',
      plural: 'Événements',
      permissions: {
        read: {
          label: 'Voir les événements',
          description: 'Voir les événements et leurs participants.',
        },
        write: {
          label: 'Modifier les événements',
          description: 'Créer, modifier et supprimer des événements.',
        },
        share: {
          label: 'Partager les événements',
          description: 'Donner accès aux événements à d’autres personnes.',
        },
      },
      operations: {
        list: 'Lister les événements',
        create: 'Créer des événements',
        'delete-occurrence': 'Supprimer une occurrence',
      },
      kinds: {},
      actions: {},
    },
  },
};

/**
 * A type other apps handle actions on: its kinds and actions translated in English, and partly
 * in French.
 */
export const FILE_TYPE: EntityTypeDefinition = {
  id: 'drive.item',
  version: 2,
  parent: 'drive.item',
  titleFields: ['name'],
  schema: { type: 'object' },
  permissions: { read: null, write: 'read', share: 'write' },
  operations: { list: 'read', read: 'read' },
  kinds: ['document', 'spreadsheet'],
  actions: {
    open: { permission: 'read', target: 'page' },
    preview: { permission: 'read', target: 'server' },
  },
  messages: {
    en: {
      name: 'File',
      plural: 'Files',
      permissions: {
        read: { label: 'View files', description: '' },
        write: { label: 'Edit files', description: '' },
        share: { label: 'Share files', description: '' },
      },
      operations: {},
      kinds: { document: 'Document', spreadsheet: 'Spreadsheet' },
      actions: { open: 'Open with {app}', preview: 'Preview with {app}' },
    },
    fr: {
      name: 'Fichier',
      plural: 'Fichiers',
      permissions: {
        read: { label: 'Voir les fichiers', description: '' },
        write: { label: 'Modifier les fichiers', description: '' },
        share: { label: 'Partager les fichiers', description: '' },
      },
      operations: {},
      kinds: { spreadsheet: 'Classeur' },
      actions: { open: 'Ouvrir avec {app}' },
    },
  },
};

export const LAUNCHER: Launcher = {
  entries: [
    {
      id: 'account',
      kind: 'account',
      name: 'Account',
      url: 'http://core.test/account',
      iconUrl: 'http://core.test/brand/account.svg',
    },
    {
      id: 'admin',
      kind: 'admin',
      name: 'Admin',
      url: 'http://core.test/admin',
      iconUrl: 'http://core.test/brand/admin.svg',
    },
  ],
  assistant: null,
};

/** What every signed-in page fetches: the session and the app switcher's launcher. */
export function signedIn(current: AccountWithPermissions): StubbedRoutes {
  return {
    [`GET ${CORE_WEB_API_PATHS.currentSession}`]: () =>
      Response.json({ current, preferences: { locale: 'en' } }),
    [`GET ${CORE_API_PATHS.launcher}`]: () => Response.json(LAUNCHER),
  };
}
