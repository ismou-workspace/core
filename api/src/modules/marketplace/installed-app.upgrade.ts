import { request as httpRequest, type IncomingMessage } from 'node:http';
import type { Socket } from 'node:net';
import type { Duplex } from 'node:stream';
import { keepsSetCookie, ownCookies, REFUSED_HEADERS } from './installed-app.proxy';
import type { MarketplaceService } from './marketplace.service';

export interface InstalledAppUpgradeOptions {
  marketplaceService: Pick<MarketplaceService, 'route' | 'portOf'>;
}

/** Answers an upgrade the core can't pass on, and closes the connection. */
function refuse(socket: Duplex, status: number, reason: string) {
  if (!socket.writable) return void socket.destroy();
  socket.end(
    `HTTP/1.1 ${status} ${reason}\r\nConnection: close\r\nContent-Length: 0\r\nCache-Control: no-store\r\n\r\n`,
  );
}

/** A response's head as written on the wire, keeping only the cookies the app owns. */
function headOf(appId: string, response: IncomingMessage): string {
  const lines = [`HTTP/1.1 ${response.statusCode} ${response.statusMessage ?? ''}`];
  const raw = response.rawHeaders;
  for (let index = 0; index + 1 < raw.length; index += 2) {
    const name = raw[index] as string;
    const value = raw[index + 1] as string;
    if (REFUSED_HEADERS.includes(name.toLowerCase())) continue;
    if (name.toLowerCase() === 'set-cookie' && !keepsSetCookie(appId, value)) continue;
    lines.push(`${name}: ${value}`);
  }
  return `${lines.join('\r\n')}\r\n\r\n`;
}

/**
 * Passes the WebSocket upgrades of the apps the core runs to their servers, as
 * `installed-app.proxy.ts` passes their requests: path, method and headers as they are, but
 * cookies (the app's own only, both ways), with `X-Forwarded-*`; then the two connections are
 * joined, byte for byte, until either ends. No CSRF protection covers a WebSocket, and the apps
 * are one site: only the app's own pages open one (a client that isn't a browser names no
 * origin, and carries no cookie). Answers whether the upgrade was for an installed app.
 */
export function createInstalledAppUpgrade({ marketplaceService }: InstalledAppUpgradeOptions) {
  return (request: IncomingMessage, socket: Duplex, head: Buffer): boolean => {
    const forwardedProto = request.headers['x-forwarded-proto'];
    const proto =
      (Array.isArray(forwardedProto) ? forwardedProto[0] : forwardedProto)?.split(',')[0]?.trim() ??
      ('encrypted' in socket && socket.encrypted ? 'https' : 'http');
    let url: URL;
    try {
      url = new URL(request.url ?? '/', `${proto}://${request.headers.host ?? 'localhost'}`);
    } catch {
      refuse(socket, 400, 'Bad Request');
      return true;
    }
    const route = marketplaceService.route(url, (socket as Partial<Socket>).localPort);
    if (!route) return false;
    if ('missing' in route) {
      refuse(socket, 404, 'Not Found');
      return true;
    }
    const { appId, path, origin } = route;
    const sent = request.headers.origin;
    if (sent === undefined ? request.headers.cookie !== undefined : sent !== origin) {
      refuse(socket, 403, 'Forbidden');
      return true;
    }
    const port = marketplaceService.portOf(appId);
    if (!port) {
      refuse(socket, 503, 'Service Unavailable');
      return true;
    }

    const headers: Record<string, string | string[]> = {};
    for (const [name, value] of Object.entries(request.headers)) {
      if (value !== undefined && name !== 'host' && name !== 'cookie') headers[name] = value;
    }
    const cookies = ownCookies(appId, request.headers.cookie ?? null);
    if (cookies) headers.cookie = cookies;
    headers.host = `127.0.0.1:${port}`;
    headers['x-forwarded-host'] = url.host;
    headers['x-forwarded-proto'] = proto;
    if (socket instanceof Object && 'remoteAddress' in socket && socket.remoteAddress) {
      headers['x-forwarded-for'] = String(socket.remoteAddress);
    }

    const upstream = httpRequest({
      host: '127.0.0.1',
      port,
      method: request.method,
      path,
      headers,
    });
    socket.on('error', () => upstream.destroy());
    upstream.on('upgrade', (response, upstreamSocket, upstreamHead) => {
      socket.write(headOf(appId, response));
      if (upstreamHead.length) socket.write(upstreamHead);
      if (head.length) upstreamSocket.write(head);
      upstreamSocket.on('error', () => socket.destroy());
      socket.on('error', () => upstreamSocket.destroy());
      upstreamSocket.on('close', () => socket.destroy());
      socket.on('close', () => upstreamSocket.destroy());
      upstreamSocket.pipe(socket);
      socket.pipe(upstreamSocket);
    });
    // The app refused to upgrade (no session, another origin): its answer goes back as it is.
    upstream.on('response', (response) => {
      socket.write(headOf(appId, response));
      response.pipe(socket);
    });
    upstream.on('error', () => refuse(socket, 502, 'Bad Gateway'));
    upstream.end();
    return true;
  };
}

export type InstalledAppUpgrade = ReturnType<typeof createInstalledAppUpgrade>;
