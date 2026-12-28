import { createServer, type IncomingHttpHeaders } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { createInstalledAppProxy } from '../../../src/modules/marketplace/installed-app.proxy';
import type { AppRoute } from '../../../src/modules/marketplace/marketplace.service';

const servers: ReturnType<typeof createServer>[] = [];
afterEach(() => {
  for (const server of servers.splice(0)) server.close();
});

/** An app's server setting all it shouldn't. */
async function startApp() {
  const received: { headers?: IncomingHttpHeaders; path?: string | undefined } = {};
  const server = createServer((request, response) => {
    received.headers = request.headers;
    received.path = request.url;
    response.setHeader('set-cookie', [
      'ismou_notes_session=mine; Path=/; HttpOnly',
      '__Host-ismou_notes_other=mine; Path=/; Secure',
      'ismou_core_session=forged; Path=/',
      'ismou_drive_session=forged; Path=/',
      'ismou_notes_wide=x; Path=/; Domain=ismou.test',
    ]);
    response.setHeader('clear-site-data', '"cookies"');
    response.end('the app');
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { port: (server.address() as AddressInfo).port, received };
}

const route: AppRoute = { appId: 'notes', origin: 'http://notes.ismou.test', path: '/a?b=1' };

describe('the proxy of the installed apps', () => {
  it('gives an app its own cookies only, and takes only its own from it', async () => {
    const app = await startApp();
    const proxy = createInstalledAppProxy({
      marketplaceService: { route: () => route, portOf: () => app.port },
    });

    const response = await proxy(
      new Request('http://notes.ismou.test/a?b=1', {
        headers: {
          cookie: 'ismou_core_session=core; ismou_notes_session=notes; ismou_drive_session=d',
        },
      }),
      { address: '10.0.0.1' },
    );

    expect(app.received.path).toBe('/a?b=1');
    expect(app.received.headers?.cookie).toBe('ismou_notes_session=notes');
    expect(app.received.headers?.['x-forwarded-host']).toBe('notes.ismou.test');
    expect(app.received.headers?.['x-forwarded-for']).toBe('10.0.0.1');
    expect(response?.headers.getSetCookie()).toEqual([
      'ismou_notes_session=mine; Path=/; HttpOnly',
      '__Host-ismou_notes_other=mine; Path=/; Secure',
    ]);
    expect(response?.headers.has('clear-site-data')).toBe(false);
    expect(await response?.text()).toBe('the app');
  });

  it('asks where the request arrived, and answers for a place without an app', async () => {
    const ports: (number | undefined)[] = [];
    const proxy = createInstalledAppProxy({
      marketplaceService: {
        route: (_url, port) => {
          ports.push(port);
          return port === 8101 ? { missing: true } : undefined;
        },
        portOf: () => undefined,
      },
    });
    const request = new Request('http://10.0.0.2/');

    expect((await proxy(request, { port: 8101 }))?.status).toBe(404);
    expect(await proxy(request, { port: 8080 })).toBeUndefined();
    expect(ports).toEqual([8101, 8080]);
  });
});
