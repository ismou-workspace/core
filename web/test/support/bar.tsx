import { setAppTransport } from '@ismou-workspace/app-client';
import { coreTransport } from '@ismou-workspace/app-react';
import {
  CORE_API_PATHS,
  CORE_SETTINGS_PATHS,
  type Entity,
  type LauncherEntry,
  type SettingsAppList,
} from '@ismou-workspace/contracts';
import { BAR_API_PATHS, type BarCommand, type SearchChunk } from '@ismou-workspace/core-contracts';
import { createQueryClient } from '@ismou-workspace/web-kit';
import type { StubbedRoutes } from '@ismou-workspace/web-kit/testing';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { expect, vi } from 'vitest';
import { barRoutes } from '../../src/bar.router';
import { LAUNCHER, MEMBER, signedIn } from './fixtures';

export const DRIVE: LauncherEntry = {
  id: 'drive',
  kind: 'app',
  name: 'Drive',
  url: 'http://drive.test/',
  iconUrl: 'http://drive.test/icon.svg',
  hasSettings: false,
  tint: null,
};

const command = (id: string, label: string, extra: Partial<BarCommand> = {}): BarCommand => ({
  id,
  app: { id: 'core', name: 'Ismou', iconUrl: 'http://core.test/brand/settings.svg' },
  icon: 'gear-six',
  label,
  keywords: [],
  run: { kind: 'open', url: 'http://core.test/settings' },
  ...extra,
});

export const COMMANDS = [
  command('core:admin', 'Réglages système'),
  command('notes:new', 'New note', {
    accepts: 'text',
    run: { kind: 'open', url: 'http://notes.test/new?kind=page' },
  }),
  command('mail:write', 'Write to', {
    accepts: 'text',
    suits: 'email',
    run: { kind: 'open', url: 'http://mail.test/new' },
  }),
];

export const SETTINGS: SettingsAppList = {
  apps: [
    {
      id: 'core',
      name: 'Ismou',
      iconUrl: 'http://core.test/brand/settings.svg',
      tint: null,
      place: 'apps',
      scopes: {
        account: {
          state: 'ready',
          overview: { summary: '', entries: [{ label: 'Préférences', page: 'main' }] },
        },
      },
    },
  ],
};

const fileType = {
  id: 'drive.file',
  version: 1,
  parent: null,
  searchable: true,
  titleFields: ['name'],
  schema: { type: 'object', properties: { name: { type: 'string' } } },
  permissions: { read: null, share: 'read' },
  operations: { list: 'read', read: 'read' },
  messages: {
    en: {
      name: 'File',
      plural: 'Files',
      permissions: {
        read: { label: 'Read', description: 'Read files.' },
        share: { label: 'Share', description: 'Share files.' },
      },
      operations: {},
    },
  },
  view: { shape: 'file', name: { field: 'name' } },
};

const provider = (id: string) => ({
  id,
  name: id,
  url: `http://${id}.test/`,
  iconUrl: `http://${id}.test/icon.svg`,
  operations: ['list', 'read'],
  available: true,
  consented: true,
  external: false,
  active: true,
  writable: true,
});

export const file = (id: string, name: string): Entity => ({
  type: 'drive.file',
  providerId: 'drive',
  ownerId: MEMBER.account.id,
  id,
  parent: null,
  place: null,
  url: `http://drive.test/files/${id}`,
  createdAt: null,
  updatedAt: null,
  data: { name },
  access: { owner: true, via: null, permissions: ['read'] } as never,
});

export const start = (...types: [type: string, app: string][]): SearchChunk => ({
  kind: 'start',
  types: types.map(([id]) => ({ ...fileType, id })) as never,
  groups: types.map(([type, app]) => ({
    type,
    app: {
      id: app.toLowerCase(),
      name: app,
      iconUrl: `http://${app.toLowerCase()}.test/icon.svg`,
      searchUrl: null,
    },
    providers: [app.toLowerCase()],
  })),
});

export const results = (type: string, app: string, ...names: string[]): SearchChunk => ({
  kind: 'results',
  type,
  provider: provider(app.toLowerCase()),
  entities: names.map((name) => ({ ...file(name, name), type, providerId: app.toLowerCase() })),
  more: false,
});

/** A search answering line by line, as the test says. */
export function streamedSearch() {
  let controller: ReadableStreamDefaultController<Uint8Array> | undefined;
  const route = () =>
    new Response(
      new ReadableStream<Uint8Array>({
        start: (opened) => {
          controller = opened;
        },
      }),
      { headers: { 'content-type': 'application/x-ndjson' } },
    );
  const send = async (...chunks: SearchChunk[]) => {
    // Sent once the typed text settled.
    await vi.waitFor(() => expect(controller).toBeDefined());
    await act(async () => {
      for (const chunk of chunks) {
        controller?.enqueue(new TextEncoder().encode(`${JSON.stringify(chunk)}\n`));
      }
    });
  };
  return { route, send };
}

export function barRoutesStubs(search = streamedSearch()): StubbedRoutes {
  return {
    ...signedIn(MEMBER),
    [`GET ${CORE_API_PATHS.launcher}`]: () =>
      Response.json({ ...LAUNCHER, entries: [DRIVE, ...LAUNCHER.entries] }),
    [`GET ${BAR_API_PATHS.commands}`]: () => Response.json({ commands: COMMANDS }),
    [`GET ${CORE_SETTINGS_PATHS.index}`]: () => Response.json(SETTINGS),
    'GET /api/artemis/capabilities': () =>
      Response.json({
        asleep: null,
        sandbox: false,
        visuals: false,
        dictation: null,
        webSearch: false,
        imageGeneration: false,
      }),
    [`GET ${BAR_API_PATHS.search}`]: search.route,
  };
}

export function renderBar(path = '/bar') {
  setAppTransport(coreTransport);
  const router = createMemoryRouter(barRoutes, { initialEntries: [path] });
  const queryClient = createQueryClient();
  queryClient.setQueryDefaults([], { retry: false });
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

export const field = () => screen.findByRole('textbox', { name: 'Search or ask Artemis' });

export async function write(text: string) {
  const input = await field();
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: text } });
  return input;
}

export const HOST_ORIGIN = 'http://drive.test';

/** Frames the page: what it posts, and a way to post to it as the host does. */
export function frame() {
  const parent = { postMessage: vi.fn() };
  const original = window.parent;
  Object.defineProperty(window, 'parent', { configurable: true, value: parent });
  return {
    parent,
    posted: () => parent.postMessage.mock.calls.map(([message]) => message),
    async send(message: object, origin = HOST_ORIGIN, source: unknown = parent) {
      const event = new MessageEvent('message', {
        data: { channel: 'ismou-bar', version: 1, ...message },
        origin,
      });
      Object.defineProperty(event, 'source', { value: source });
      await act(async () => {
        window.dispatchEvent(event);
      });
    },
    restore: () => Object.defineProperty(window, 'parent', { configurable: true, value: original }),
  };
}

export const HELLO = {
  type: 'hello',
  host: { appId: 'drive', name: 'Drive', url: 'http://drive.test/' },
  title: 'Drive',
};

export const context = (extra: object = {}) => ({
  type: 'context',
  context: {
    title: 'Files',
    entities: [],
    actions: [],
    commands: [],
    localSearch: false,
    ...extra,
  },
});
