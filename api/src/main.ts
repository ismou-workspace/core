import type { Server } from 'node:http';
import {
  createLogger,
  createSecretBox,
  loadSecretKey,
  startHttpServer,
} from '@ismou-workspace/server-kit';
import { createCoreApp } from './core.app';
import { loadCoreConfig } from './core.config';
import { openCoreDatabase } from './database/core-database';
import { READY_MESSAGE } from './modules/core-update/launcher.protocol';
import { createAppSupervisor } from './modules/marketplace/app-process.supervisor';

const logger = createLogger({ name: 'core' });
const config = loadCoreConfig();
const { database, close } = openCoreDatabase(config);
const supervisor = createAppSupervisor({ logger, sandbox: config.apps?.sandbox });
const secrets = createSecretBox(
  loadSecretKey({ databasePath: config.databasePath, key: config.secretKey }),
);
const app = createCoreApp({
  database,
  config,
  secrets,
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
  },
  onShutdown: () => {
    // The installed apps stop with the core: they finish their requests and exit.
    supervisor.stopAll();
    close();
  },
});
// Under the image's launcher, the core tells it once it listens: a new version started.
(server as Server).once('listening', () => process.send?.({ type: READY_MESSAGE }));
// WebSockets reach the apps the core runs (Notes edits together over one); the core has none.
(server as Server).on('upgrade', (request, socket, head) => {
  if (!app.upgrade(request, socket, head)) socket.destroy();
});
