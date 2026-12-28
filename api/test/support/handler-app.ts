import type { HandledAction } from '@ismou-workspace/app-server';
import {
  type AppManifestDeclaration,
  CORE_API_PATHS,
  type EntityResult,
  fillPath,
} from '@ismou-workspace/contracts';
import type { TestBrowser } from '@ismou-workspace/test-kit';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { startTestApp, type TestApp } from './test-app';
import { enrollApp, type TestCore } from './test-core';
import { NOTE_TYPE, NOTE_TYPES } from './test-types';

/** Where a handling app serves its icons of note kinds. */
export const NOTE_ICONS = { plain: '/icons/plain.svg', rich: '/icons/rich.svg' } as const;

/** Where a handling app serves the blank rich note new ones start from. */
export const RICH_TEMPLATE_PATH = '/templates/rich.note';

/** The handling app's blank rich note: in French when asked, in English otherwise. */
export const richTemplate = (locale: string | undefined) =>
  locale === 'fr' ? 'Note riche vierge' : 'Blank rich note';

/**
 * An app handling notes for other apps, out of the app switcher: it supports both kinds (rich
 * ones with a template), opens both (a page) and previews rich ones (its server).
 */
export const viewerManifest = (id = 'viewer', name = 'Viewer'): AppManifestDeclaration => ({
  id,
  name,
  permissions: ['account:read', 'notes.note:read'],
  types: NOTE_TYPES,
  listed: false,
  kinds: {
    [NOTE_TYPE.id]: [
      { kind: 'rich', icon: NOTE_ICONS.rich, template: RICH_TEMPLATE_PATH },
      { kind: 'plain', icon: NOTE_ICONS.plain },
    ],
  },
  handles: { [NOTE_TYPE.id]: { open: ['rich', 'plain'], preview: ['rich'] } },
});

/** One `server` action the handling app ran: the call, and what the caller accepts. */
export interface HandledCall {
  call: HandledAction;
  accept: string | null;
}

export interface HandlerApp {
  app: TestApp;
  /** Every action it ran, in order. */
  calls: HandledCall[];
  /** The query of every request for its template, in order. */
  templateRequests: URLSearchParams[];
}

/**
 * Starts and enrolls a handling app. Its preview reads the note with the grant the core gave it
 * and answers a "picture" of its title; a note titled `refused` makes it answer 422, `broken` 500.
 */
export async function startHandlerApp(
  core: TestCore,
  admin: TestBrowser,
  manifest = viewerManifest(),
): Promise<HandlerApp> {
  const calls: HandledCall[] = [];
  const templateRequests: URLSearchParams[] = [];
  const app = await startTestApp(core.url, {
    manifest,
    routes: new Hono().get(RICH_TEMPLATE_PATH, (context) => {
      const query = new URL(context.req.url).searchParams;
      templateRequests.push(query);
      return context.body(richTemplate(query.get('locale') ?? undefined), 200, {
        'content-type': 'application/x-rich-note',
      });
    }),
    handlers: (platformCore) => ({
      [NOTE_TYPE.id]: {
        async preview(call, request) {
          calls.push({ call, accept: request.headers.get('accept') });
          const { entity, grant } = call;
          const read = await platformCore().withToken(
            grant.accessToken,
            fillPath(CORE_API_PATHS.entity, {
              type: entity.type,
              providerId: entity.providerId,
              ownerId: entity.ownerId,
              entityId: entity.id,
            }),
          );
          if (!read.ok) throw new HTTPException(502, { message: `Read ${read.status}.` });
          const { title } = ((await read.json()) as EntityResult).entity.data as { title: string };
          if (title === 'refused') throw new HTTPException(422, { message: 'Not this one.' });
          if (title === 'broken') throw new Error('Broken.');
          return new Response(`${manifest.name} picture of ${title}`, {
            headers: { 'content-type': 'image/png' },
          });
        },
      },
    }),
  });
  await enrollApp(core, admin, app);
  return { app, calls, templateRequests };
}
