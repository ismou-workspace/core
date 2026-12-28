import type { ApiErrorBody } from '@ismou-workspace/contracts';
import { proxy } from 'hono/proxy';
import type { MarketplaceService } from './marketplace.service';

export interface InstalledAppProxyOptions {
  marketplaceService: Pick<MarketplaceService, 'route' | 'portOf'>;
}

const errorResponse = (message: string, status: number, retry = true) =>
  Response.json({ error: { message } } satisfies ApiErrorBody, {
    status,
    headers: { 'Cache-Control': 'no-store', ...(retry ? { 'Retry-After': '5' } : {}) },
  });

/**
 * Whether a cookie name is the app's own: the platform names cookies `ismou_<owner>_<purpose>`
 * (`createHttpOnlyCookie`), `__Host-` first over https.
 */
export const ownsCookie = (appId: string, name: string) =>
  name.replace(/^__Host-/, '').startsWith(`ismou_${appId}_`);

/** The request's cookies the app owns: never the core's session, nor another app's. */
export function ownCookies(appId: string, header: string | null): string | undefined {
  const kept = (header ?? '')
    .split(';')
    .map((cookie) => cookie.trim())
    .filter((cookie) => ownsCookie(appId, cookie.slice(0, cookie.indexOf('='))));
  return kept.length ? kept.join('; ') : undefined;
}

/**
 * Whether an app may set this cookie: under its own name, and for its own host only (a
 * `Domain` would reach the core and the other apps).
 */
export function keepsSetCookie(appId: string, cookie: string): boolean {
  const [pair = '', ...attributes] = cookie.split(';');
  return (
    ownsCookie(appId, pair.slice(0, pair.indexOf('=')).trim()) &&
    !attributes.some((attribute) => /^\s*domain\s*=/i.test(attribute))
  );
}

/** Headers an app may not send: `"cookies"` there would sign the whole site out. */
export const REFUSED_HEADERS = ['clear-site-data'];

/** The app's response, setting only its own cookies and clearing nothing of the site's. */
function confined(appId: string, response: Response): Response {
  const setCookies = response.headers.getSetCookie();
  if (!setCookies.length && !REFUSED_HEADERS.some((name) => response.headers.has(name))) {
    return response;
  }
  const headers = new Headers(response.headers);
  for (const name of [...REFUSED_HEADERS, 'set-cookie']) headers.delete(name);
  for (const cookie of setCookies) {
    if (keepsSetCookie(appId, cookie)) headers.append('set-cookie', cookie);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

/**
 * Passes the requests for the apps the core runs (each its own origin) to their servers: path,
 * method, headers and body as they are, but cookies: an app gets (and sets) its own only. The
 * app's own stack answers (its headers, its CSRF protection); the core's stays out.
 */
export function createInstalledAppProxy({ marketplaceService }: InstalledAppProxyOptions) {
  /** The response of the installed app, or `undefined` for a request it isn't for. */
  return async (
    request: Request,
    { address, port: localPort }: { address?: string | undefined; port?: number | undefined } = {},
  ): Promise<Response | undefined> => {
    const url = new URL(request.url);
    const route = marketplaceService.route(url, localPort);
    if (!route) return undefined;
    if ('missing' in route) return errorResponse('No application lives here.', 404, false);
    const { appId, path } = route;
    const port = marketplaceService.portOf(appId);
    if (!port) return errorResponse('This application is not running at the moment.', 503);
    const headers = new Headers(request.headers);
    headers.delete('host');
    const cookies = ownCookies(appId, headers.get('cookie'));
    if (cookies) headers.set('cookie', cookies);
    else headers.delete('cookie');
    headers.set('x-forwarded-host', url.host);
    headers.set('x-forwarded-proto', url.protocol.replace(':', ''));
    if (address) headers.set('x-forwarded-for', address);
    try {
      const response = await proxy(`http://127.0.0.1:${port}${path}`, {
        raw: request,
        headers,
        redirect: 'manual',
      });
      return confined(appId, response);
    } catch {
      return errorResponse('This application did not answer.', 502);
    }
  };
}

export type InstalledAppProxy = ReturnType<typeof createInstalledAppProxy>;
