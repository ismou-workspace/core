import {
  APP_PROTOCOL_PATHS,
  type AppManifest,
  appEndpoint,
  CORE_API_PATHS,
  type EntityHandlerList,
  type EntityKindList,
  fillPath,
  type Launcher,
} from '@ismou-workspace/contracts';
import { CORE_WEB_API_PATHS, type EnrolledAppList } from '@ismou-workspace/core-contracts';
import { createTestBrowser, type TestBrowser } from '@ismou-workspace/test-kit';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  type HandlerApp,
  NOTE_ICONS,
  RICH_TEMPLATE_PATH,
  richTemplate,
  startHandlerApp,
  viewerManifest,
} from '../../support/handler-app';
import { appTokenOf, startTestApp, type TestApp } from '../../support/test-app';
import {
  enrollApp,
  register,
  signInToApp,
  startTestCore,
  type TestCore,
} from '../../support/test-core';
import { NOTE_TYPE } from '../../support/test-types';

let core: TestCore;
let admin: TestBrowser;
let notes: TestApp;
let viewer: HandlerApp;
let apps: TestApp[];

beforeEach(async () => {
  core = await startTestCore();
  admin = createTestBrowser();
  await register(core, admin, 'ada@example.com');
  notes = await startTestApp(core.url);
  await enrollApp(core, admin, notes);
  viewer = await startHandlerApp(core, admin);
  apps = [notes, viewer.app];
});

afterEach(async () => {
  for (const app of apps) await app.close();
  await core.close();
});

const listApps = async () =>
  ((await (await admin.request(core.api(CORE_WEB_API_PATHS.apps))).json()) as EnrolledAppList).apps;

const handlersPath = (type: string) => fillPath(CORE_API_PATHS.entityHandlers, { type });

const kindsPath = (type: string) => fillPath(CORE_API_PATHS.entityKinds, { type });

const templatePath = (appId: string, kind: string, type = NOTE_TYPE.id) =>
  fillPath(CORE_API_PATHS.entityKindTemplate, { type, appId, kind });

/** What the app sends at its start, with its own token. */
const sendManifest = async (app: TestApp, manifest: AppManifest) =>
  fetch(core.api(CORE_API_PATHS.appManifest), {
    method: 'PUT',
    headers: {
      authorization: `Bearer ${await appTokenOf(app)}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify(manifest),
  });

describe('handling apps', () => {
  it('are enrolled with what they support and handle, and whether they are listed', async () => {
    const [listed, handling] = await listApps();

    expect(listed).toMatchObject({ id: 'notes', listed: true, kinds: {}, handles: {} });
    expect(handling).toMatchObject({
      id: 'viewer',
      listed: false,
      kinds: viewerManifest().kinds,
      handles: viewerManifest().handles,
    });
  });

  it('wait under the app switcher’s “Show more” when not listed, Admin last', async () => {
    const launcher = (await (
      await admin.request(core.api(CORE_API_PATHS.launcher))
    ).json()) as Launcher;

    expect(launcher.entries.map(({ id, more }) => [id, more ?? false])).toEqual([
      ['artemis', false],
      ['notes', false],
      ['account', true],
      ['viewer', true],
      ['admin', true],
    ]);
  });

  it('are offered by type, in the apps’ order, with their kinds’ icons and their pages', async () => {
    const lens = await startHandlerApp(core, admin, viewerManifest('lens', 'Lens'));
    apps.push(lens.app);
    await signInToApp(admin, notes);
    const page = (app: TestApp, action: string) =>
      appEndpoint(app.url, fillPath(APP_PROTOCOL_PATHS.handle, { type: NOTE_TYPE.id, action }));
    const handler = (app: TestApp, name: string, action: string, kind: 'plain' | 'rich') => ({
      appId: app.id,
      appName: name,
      action,
      kind,
      iconUrl: appEndpoint(app.url, NOTE_ICONS[kind]),
      url: page(app, action),
    });

    const fromApp = await fetch(core.api(handlersPath(NOTE_TYPE.id)), {
      headers: { authorization: `Bearer ${notes.accessTokens()[0]}` },
    });
    const fromCore = await admin.request(core.api(handlersPath(NOTE_TYPE.id)));

    expect(fromApp.status).toBe(200);
    const { handlers } = (await fromApp.json()) as EntityHandlerList;
    expect(handlers).toEqual([
      handler(viewer.app, 'Viewer', 'open', 'rich'),
      handler(viewer.app, 'Viewer', 'open', 'plain'),
      handler(viewer.app, 'Viewer', 'preview', 'rich'),
      handler(lens.app, 'Lens', 'open', 'rich'),
      handler(lens.app, 'Lens', 'open', 'plain'),
      handler(lens.app, 'Lens', 'preview', 'rich'),
    ]);
    expect(((await fromCore.json()) as EntityHandlerList).handlers).toEqual(handlers);
  });

  it('are listed for known types only, to signed-in accounts', async () => {
    const unknown = await admin.request(core.api(handlersPath('notes.unknown')));
    const anonymous = await fetch(core.api(handlersPath(NOTE_TYPE.id)));

    expect(unknown.status).toBe(404);
    expect(anonymous.status).toBe(401);
  });

  it('wait for an administrator to handle more, and stop being listed at once', async () => {
    const manifest = await viewer.app.manifest();
    const handles = manifest.handles?.[NOTE_TYPE.id] ?? {};
    const unlisted = { ...(await notes.manifest()), listed: false };

    expect((await sendManifest(notes, unlisted)).status).toBe(204);
    const wider: AppManifest = {
      ...manifest,
      handles: { [NOTE_TYPE.id]: { ...handles, preview: ['rich', 'plain'] } },
    };
    expect((await sendManifest(viewer.app, wider)).status).toBe(204);

    const [notesApp, viewerApp] = await listApps();
    expect(notesApp).toMatchObject({ listed: false, pendingUpdate: null });
    expect(viewerApp?.handles).toEqual(manifest.handles);
    expect(viewerApp?.pendingUpdate?.handles).toEqual(wider.handles);
  });
});

describe('supported kinds', () => {
  it('are listed by type, in the apps’ order, with their icons and whether they have a template', async () => {
    const lens = await startHandlerApp(core, admin, viewerManifest('lens', 'Lens'));
    apps.push(lens.app);
    await signInToApp(admin, notes);
    const kind = (app: TestApp, name: string, id: 'plain' | 'rich') => ({
      appId: app.id,
      appName: name,
      kind: id,
      iconUrl: appEndpoint(app.url, NOTE_ICONS[id]),
      hasTemplate: id === 'rich',
    });

    const fromApp = await fetch(core.api(kindsPath(NOTE_TYPE.id)), {
      headers: { authorization: `Bearer ${notes.accessTokens()[0]}` },
    });
    const fromCore = await admin.request(core.api(kindsPath(NOTE_TYPE.id)));
    const folders = await admin.request(core.api(kindsPath('notes.folder')));

    expect(fromApp.status).toBe(200);
    const { kinds } = (await fromApp.json()) as EntityKindList;
    expect(kinds).toEqual([
      kind(viewer.app, 'Viewer', 'rich'),
      kind(viewer.app, 'Viewer', 'plain'),
      kind(lens.app, 'Lens', 'rich'),
      kind(lens.app, 'Lens', 'plain'),
    ]);
    expect(((await fromCore.json()) as EntityKindList).kinds).toEqual(kinds);
    // No app supports kinds of folders.
    expect(await folders.json()).toEqual({ kinds: [] });
  });

  it('are listed for known types only, to signed-in accounts', async () => {
    const unknown = await admin.request(core.api(kindsPath('notes.unknown')));
    const anonymous = await fetch(core.api(kindsPath(NOTE_TYPE.id)));

    expect(unknown.status).toBe(404);
    expect(anonymous.status).toBe(401);
  });

  it('give their templates, fetched from the app, as a file to store', async () => {
    await signInToApp(admin, notes);

    const fromApp = await fetch(core.api(templatePath('viewer', 'rich')), {
      headers: { authorization: `Bearer ${notes.accessTokens()[0]}` },
    });
    const french = await admin.request(core.api(`${templatePath('viewer', 'rich')}?locale=fr`));

    expect(fromApp.status).toBe(200);
    expect(await fromApp.text()).toBe(richTemplate(undefined));
    expect(Object.fromEntries(fromApp.headers)).toMatchObject({
      'content-type': 'application/x-rich-note',
      'content-disposition': `attachment; filename="${RICH_TEMPLATE_PATH.split('/').at(-1)}"`,
      'x-content-type-options': 'nosniff',
      'cache-control': 'private, max-age=300',
    });
    expect(fromApp.headers.get('content-security-policy')).toContain('sandbox');
    expect(await french.text()).toBe(richTemplate('fr'));
    expect(viewer.templateRequests.map((query) => query.get('locale'))).toEqual([null, 'fr']);
  });

  it('have no template where the app offers none or supports no such kind', async () => {
    const paths = [
      templatePath('viewer', 'plain'),
      templatePath('viewer', 'scribble'),
      templatePath('notes', 'rich'),
      templatePath('nobody', 'rich'),
      templatePath('viewer', 'rich', 'notes.unknown'),
    ];
    const statuses: number[] = [];
    for (const path of paths) statuses.push((await admin.request(core.api(path))).status);
    const badLocale = await admin.request(core.api(`${templatePath('viewer', 'rich')}?locale=xx`));
    const anonymous = await fetch(core.api(templatePath('viewer', 'rich')));

    expect(statuses).toEqual([404, 404, 404, 404, 404]);
    expect(badLocale.status).toBe(400);
    expect(anonymous.status).toBe(401);
    expect(viewer.templateRequests).toEqual([]);
  });

  it('change icons and template paths at once, but wait for an administrator to add a template', async () => {
    const manifest = await viewer.app.manifest();
    const [rich, plain] = manifest.kinds?.[NOTE_TYPE.id] ?? [];
    if (!rich || !plain) throw new Error('The viewer supports two kinds.');
    const withKinds = (...kinds: (typeof rich)[]): AppManifest => ({
      ...manifest,
      kinds: { [NOTE_TYPE.id]: kinds },
    });

    const moved = { ...rich, icon: '/icons/other.svg', template: '/templates/other.note' };
    expect((await sendManifest(viewer.app, withKinds(moved, plain))).status).toBe(204);
    const [, updated] = await listApps();
    expect(updated).toMatchObject({ kinds: withKinds(moved, plain).kinds, pendingUpdate: null });

    const templated = withKinds(moved, { ...plain, template: '/templates/plain.note' });
    expect((await sendManifest(viewer.app, templated)).status).toBe(204);
    const [, pending] = await listApps();
    expect(pending?.kinds).toEqual(withKinds(moved, plain).kinds);
    expect(pending?.pendingUpdate?.kinds).toEqual(templated.kinds);
  });

  it('wait for an administrator when the app supports another kind', async () => {
    const supporting: AppManifest = {
      ...(await notes.manifest()),
      kinds: { [NOTE_TYPE.id]: [{ kind: 'plain', icon: NOTE_ICONS.plain }] },
    };

    expect((await sendManifest(notes, supporting)).status).toBe(204);

    const [notesApp] = await listApps();
    expect(notesApp?.kinds).toEqual({});
    expect(notesApp?.pendingUpdate?.kinds).toEqual(supporting.kinds);
  });
});
