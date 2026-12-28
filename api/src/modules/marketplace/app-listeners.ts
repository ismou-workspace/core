import type { IncomingMessage, Server } from 'node:http';
import type { Duplex } from 'node:stream';
import { serve } from '@hono/node-server';
import type { Logger } from '@ismou-workspace/server-kit';
import type { PortRange } from './app-ports';

export interface AppListenersOptions {
  ports: PortRange;
  /** The core's own port, served already. */
  corePort: number;
  /** The core's: it passes what arrives on an app's port on to that app. */
  fetch: Parameters<typeof serve>[0]['fetch'];
  /** A WebSocket upgrade: `false` for one nothing takes. */
  upgrade: (request: IncomingMessage, socket: Duplex, head: Buffer) => boolean;
  logger: Logger;
}

/** Listens on every port apps may take: one installed later is reached at once. */
export function listenOnAppPorts({ ports, corePort, fetch, upgrade, logger }: AppListenersOptions) {
  const servers: Server[] = [];
  for (let port = ports.first; port <= ports.last; port += 1) {
    if (port === corePort) continue;
    const server = serve({ fetch, port }) as Server;
    server.on('error', (error) =>
      logger.error({ err: error, port }, 'A port of the apps could not be opened'),
    );
    server.on('upgrade', (request, socket, head) => {
      if (!upgrade(request, socket, head)) socket.destroy();
    });
    servers.push(server);
  }
  return {
    close() {
      for (const server of servers) {
        server.close();
        server.closeAllConnections();
      }
    },
  };
}
