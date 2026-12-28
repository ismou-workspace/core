import { createServer, type IncomingHttpHeaders, request, type Server } from 'node:http';
import type { AddressInfo, Socket } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { createInstalledAppUpgrade } from '../../../src/modules/marketplace/installed-app.upgrade';

type Route = ReturnType<
  Parameters<typeof createInstalledAppUpgrade>[0]['marketplaceService']['route']
>;

const servers: Server[] = [];
/** Every connection made: upgraded ones leave their server's hands, so they are ended here. */
const sockets = new Set<Socket>();
afterEach(async () => {
  for (const socket of sockets) socket.destroy();
  sockets.clear();
  await Promise.all(
    servers.splice(0).map(
      (server) =>
        new Promise<void>((resolve) => {
          server.closeAllConnections();
          server.close(() => resolve());
        }),
    ),
  );
});

async function listen(server: Server): Promise<number> {
  servers.push(server);
  server.on('connection', (socket) => sockets.add(socket));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return (server.address() as AddressInfo).port;
}

/**
 * An app's server: it upgrades `/notes/socket` (setting its own cookie and one of the
 * core's), echoes what it receives, and refuses anything else with a 403.
 */
async function startApp() {
  const received: { headers?: IncomingHttpHeaders; path?: string } = {};
  const server = createServer((_request, response) => response.writeHead(404).end());
  server.on('upgrade', (incoming, socket: Socket) => {
    received.headers = incoming.headers;
    received.path = incoming.url;
    if (incoming.url !== '/notes/socket?doc=1') {
      socket.end('HTTP/1.1 403 Forbidden\r\nContent-Length: 6\r\n\r\nrefused');
      return;
    }
    socket.write(
      'HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n' +
        'Set-Cookie: ismou_notes_session=mine; Path=/\r\nSet-Cookie: ismou_core_session=forged; Path=/\r\n\r\n',
    );
    socket.on('data', (data) => socket.write(data));
  });
  return { port: await listen(server), received };
}

/** The core's HTTP server, passing upgrades to the app as `route` says. */
async function startCore(appPort: number | undefined, route: (url: URL) => Route) {
  const upgrade = createInstalledAppUpgrade({
    marketplaceService: { route, portOf: () => appPort },
  });
  const server = createServer((_request, response) => response.writeHead(404).end());
  server.on('upgrade', (incoming, socket, head) => {
    if (!upgrade(incoming, socket, head)) socket.destroy();
  });
  return listen(server);
}

const toNotes = (url: URL): Route =>
  url.pathname.startsWith('/notes')
    ? { appId: 'notes', origin: 'http://ismou.test', path: `${url.pathname}${url.search}` }
    : undefined;

interface Upgraded {
  status?: number;
  headers: IncomingHttpHeaders;
  socket?: Socket;
}

function upgradeAt(
  port: number,
  path: string,
  cookie?: string,
  origin: string | null = 'http://ismou.test',
): Promise<Upgraded> {
  return new Promise((resolve, reject) => {
    const client = request({
      host: '127.0.0.1',
      port,
      path,
      headers: {
        connection: 'Upgrade',
        upgrade: 'websocket',
        ...(origin ? { origin } : {}),
        ...(cookie ? { cookie } : {}),
      },
    });
    client.on('upgrade', (response, socket) =>
      resolve({ status: response.statusCode, headers: response.headers, socket }),
    );
    client.on('response', (response) => {
      response.resume();
      resolve({ status: response.statusCode, headers: response.headers });
    });
    client.on('error', reject);
    client.end();
  });
}

describe('WebSocket upgrades of the installed apps', () => {
  it('reach the app with its own cookies only, and join both ends', async () => {
    const app = await startApp();
    const core = await startCore(app.port, toNotes);

    const upgraded = await upgradeAt(
      core,
      '/notes/socket?doc=1',
      'ismou_core_session=core; ismou_notes_session=notes; ismou_other_session=x',
    );

    expect(upgraded.status).toBe(101);
    expect(app.received.path).toBe('/notes/socket?doc=1');
    expect(app.received.headers?.cookie).toBe('ismou_notes_session=notes');
    expect(app.received.headers?.origin).toBe('http://ismou.test');
    expect(app.received.headers?.['x-forwarded-host']).toBe(`127.0.0.1:${core}`);
    expect(app.received.headers?.['x-forwarded-proto']).toBe('http');
    expect(upgraded.headers['set-cookie']).toEqual(['ismou_notes_session=mine; Path=/']);
    const socket = upgraded.socket as Socket;
    const echoed = new Promise<string>((resolve) =>
      socket.once('data', (data) => resolve(String(data))),
    );
    socket.write('hello');
    expect(await echoed).toBe('hello');
    socket.destroy();
  });

  it('refuses another origin of the same site, before the app hears of it', async () => {
    const app = await startApp();
    const core = await startCore(app.port, toNotes);
    const cookie = 'ismou_notes_session=notes';
    const path = '/notes/socket?doc=1';

    expect((await upgradeAt(core, path, cookie, 'http://drive.ismou.test')).status).toBe(403);
    expect((await upgradeAt(core, path, cookie, null)).status).toBe(403);
    expect(app.received.path).toBeUndefined();
    // Not a browser: no origin, and no cookie either.
    expect((await upgradeAt(core, path, undefined, null)).status).toBe(101);
  });

  it("passes the app's refusal on", async () => {
    const app = await startApp();
    const core = await startCore(app.port, toNotes);

    expect((await upgradeAt(core, '/notes/other')).status).toBe(403);
  });

  it('refuses an app that is not running, and leaves the rest to the core', async () => {
    const stopped = await startCore(undefined, toNotes);
    expect((await upgradeAt(stopped, '/notes/socket?doc=1')).status).toBe(503);

    const core = await startCore(undefined, toNotes);
    await expect(upgradeAt(core, '/api/anything')).rejects.toThrow();
  });

  it('refuses an address holding no app', async () => {
    const core = await startCore(4, () => ({ missing: true }));

    expect((await upgradeAt(core, '/socket')).status).toBe(404);
  });
});
