import type { SettingsDefinition } from '@ismou-workspace/app-server';
import type { SettingsPage } from '@ismou-workspace/contracts';
import { FieldError } from '@ismou-workspace/server-kit';
import type { TestBrowser } from '@ismou-workspace/test-kit';
import { HTTPException } from 'hono/http-exception';
import { createMemoryProviders } from './memory-providers';
import { SAMPLE_MANIFEST, startTestApp } from './test-app';
import { enrollApp, type TestCore } from './test-core';

/*
 * The sample app with settings of its own, built by `app-server`: one of each thing the core's
 * gateway treats apart.
 */

/** What the app holds, and the calls its actions received. */
export function createSettingsState() {
  return {
    pictures: true,
    storage: null as string | null,
    calls: [] as {
      action: string;
      accountId: string;
      input: Record<string, unknown>;
      files: string[];
    }[],
  };
}

export type SettingsState = ReturnType<typeof createSettingsState>;

const field = { kind: 'app', id: 'storage', label: 'Where new notes go' } as const;

const submit = (label: string) => ({ submit: label, blocks: [] });

function mainPage(state: SettingsState): SettingsPage {
  return {
    title: 'Notes',
    blocks: [
      {
        block: 'section',
        fields: [
          { kind: 'toggle', id: 'pictures', label: 'Pictures', value: state.pictures },
          { ...field, from: { provides: 'notes.note' }, value: state.storage, options: [] },
        ],
      },
      {
        block: 'list',
        id: 'sources',
        items: [
          {
            id: 'first',
            title: 'First',
            media: { image: '/first.svg' },
            actions: [{ id: 'remove', label: 'Remove', password: true }],
          },
        ],
        cursor: 'second',
      },
    ],
    actions: [
      { id: 'wipe', label: 'Delete everything', tone: 'danger', password: true },
      { id: 'export', label: 'Export', download: true },
      { id: 'import', label: 'Import', form: submit('Import') },
      { id: 'refuse', label: 'Refuse' },
      { id: 'leave', label: 'Sign in elsewhere' },
    ],
  };
}

function definitionOf(state: SettingsState, title: string): SettingsDefinition {
  const record =
    (action: string) =>
    ({
      accountId,
      input,
      files,
    }: {
      accountId: string;
      input: Record<string, unknown>;
      files: Record<string, File>;
    }) => {
      state.calls.push({ action, accountId, input, files: Object.keys(files) });
      return { message: 'Done' };
    };
  return {
    overview: ({ locale }) => ({
      summary: `${title} (${locale})`,
      entries: [{ label: 'Pictures', page: 'main', field: 'pictures' }],
    }),
    pages: {
      main: {
        page: () => mainPage(state),
        fields: {
          pictures: ({ value }) => {
            state.pictures = value === true;
          },
          storage: ({ value }) => {
            state.storage = value as string | null;
          },
        },
        lists: {
          sources: () => ({
            items: [
              {
                id: 'second',
                title: 'Second',
                actions: [{ id: 'forget', label: 'Forget', password: true }],
              },
            ],
          }),
        },
      },
    },
    actions: {
      wipe: { password: true, run: record('wipe') },
      remove: { password: true, run: record('remove') },
      forget: { password: true, run: record('forget') },
      import: record('import'),
      export: () =>
        new Response('the notes', {
          headers: {
            'content-type': 'text/html',
            'content-disposition': 'inline; filename="notes.html"',
          },
        }),
      refuse: ({ input }) => {
        if (input.conflict) throw new HTTPException(409, { message: 'Not now.' });
        throw new FieldError({ name: 'Already taken.' });
      },
      leave: () => ({ open: '/connect?to=elsewhere' }),
    },
  };
}

/** Starts the app and enrolls it, providing `notes.*` and describing settings in both scopes. */
export async function startSettingsApp(core: TestCore, admin: TestBrowser) {
  const state = createSettingsState();
  const app = await startTestApp(core.url, {
    manifest: {
      ...SAMPLE_MANIFEST,
      settings: { scopes: ['account', 'administration'], place: 'apps' },
    },
    providers: createMemoryProviders().providers,
    settings: {
      account: definitionOf(state, 'Yours'),
      administration: definitionOf(state, 'Everyone’s'),
    },
  });
  const enrolled = await enrollApp(core, admin, app);
  return { app, state, enrolled };
}
