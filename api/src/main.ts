import type { Server } from 'node:http';
import { usesAppPorts } from '@ismou-workspace/core-contracts';
import { createLogger, loadSecretKey, startHttpServer } from '@ismou-workspace/server-kit';
import { createCoreApp } from './core.app';
import { loadCoreConfig } from './core.config';
import { openCoreDatabase } from './database/core-database';
import { applyPendingRestore } from './modules/backups/backup-restore';
import { READY_MESSAGE } from './modules/core-update/launcher.protocol';
import { listenOnAppPorts } from './modules/marketplace/app-listeners';
import { createAppSupervisor } from './modules/marketplace/app-process.supervisor';

const logger = createLogger({ name: 'core' });
const config = loadCoreConfig();
// A restore staged before the last stop takes the data's place, before anything reads it.
if (config.updates) {
  const restored = applyPendingRestore({
    databasePath: config.databasePath,
    coreHome: config.updates.home,
    appsFolder: config.apps?.folder ?? null,
  });
  if (restored) logger.info('A backup was restored');
}
const { database, close } = openCoreDatabase(config);
const supervisor = createAppSupervisor({ logger, sandbox: config.apps?.sandbox });
const key = loadSecretKey({ databasePath: config.databasePath, key: config.secretKey });
const app = createCoreApp({
  database,
  config,
  key,
  logger,
  runBackgroundJobs: true,
  supervisor,
});
const server = startHttpServer({
  app,
  port: config.port,
  name: 'core',
  logger,
  // Answers being written save what they wrote, and every stream ends.
  onClosing: () => {
    void app.stopArtemis();
    app.closeStreams();
    app.backups.stop();
    appListeners?.close();
  },
  onShutdown: () => {
    // The installed apps stop with the core: they finish their requests and exit.
    supervisor.stopAll();
    close();
  },
});
// Under the image's launcher, the core tells it once it listens: a new version started.
(server as Server).once('listening', () => process.send?.({ type: READY_MESSAGE }));
// At an IP address, each app the core runs is reached on a port of its own.
const appListeners =
  config.apps?.ports && usesAppPorts(config.publicUrl)
    ? listenOnAppPorts({
        ports: config.apps.ports,
        corePort: config.port,
        fetch: app.fetch,
        upgrade: app.upgrade,
        logger,
      })
    : undefined;
// WebSockets reach the apps the core runs (Notes edits together over one); the core has none.
(server as Server).on('upgrade', (request, socket, head) => {
  if (!app.upgrade(request, socket, head)) socket.destroy();
});
