import { CORE_SETTINGS_PATHS, type SettingsPage } from '@ismou-workspace/contracts';
import { type StubbedRoutes, stubFetch } from '@ismou-workspace/web-kit/testing';
import { MEMBER, signedIn } from './fixtures';
import { renderRoute } from './render-route';

export const MAIL = {
  id: 'mail',
  name: 'Mail',
  iconUrl: 'http://mail.test/icon.svg',
  tint: 'blue',
  place: 'apps',
  scopes: { account: { state: 'ready', overview: { summary: '', entries: [] } } },
} as const;

export const PAGE_PATH = '/api/settings/mail/account/pages/main';
export const actionPath = (action: string) => `/api/settings/mail/account/actions/${action}`;
export const PATCH = `PATCH ${PAGE_PATH}`;
export const post = (action: string) => `POST ${actionPath(action)}`;

export const json = (body: unknown, init?: ResponseInit) => Response.json(body, init);
export const failure = (status: number, message: string, fields?: Record<string, string>) =>
  Response.json({ error: { message, ...(fields && { fields }) } }, { status });

export const section = (...fields: unknown[]) => ({ block: 'section', fields });
export const page = (...blocks: unknown[]) => ({ title: 'Settings', blocks }) as SettingsPage;

export const sent = (request: { init: RequestInit | undefined }) =>
  JSON.parse(String(request.init?.body));

/** Mail's account page as `answer` says, in the whole client. */
export function showSettings(
  answer: unknown | (() => unknown),
  routes: StubbedRoutes = {},
  path = '/settings/apps/mail',
) {
  const fetch = stubFetch({
    ...signedIn(MEMBER),
    [`GET ${CORE_SETTINGS_PATHS.index}`]: () => json({ apps: [MAIL] }),
    [`GET ${PAGE_PATH}`]: () => {
      const body = typeof answer === 'function' ? (answer as () => unknown)() : answer;
      return body instanceof Response ? body : json(body);
    },
    ...routes,
  });
  return { router: renderRoute(path), fetch };
}
