import { resolve } from 'node:path';
import { APP_PROTOCOL_PATHS, fillPath, RETURN_TO_PARAM } from '@ismou-workspace/contracts';
import {
  type AccountWithPermissions,
  CORE_INTERACTION_PATHS,
  CORE_WEB_API_PATHS,
  type ConsentDecisionResult,
  type CurrentAccountResponse,
  type EnrolledApp,
} from '@ismou-workspace/core-contracts';
import { IN_MEMORY_DATABASE, type Logger } from '@ismou-workspace/server-kit';
import { startTestServer, type TestBrowser } from '@ismou-workspace/test-kit';
import type { BuiltIns } from '../../src/built-ins';
import { createCoreApp } from '../../src/core.app';
import type { CoreConfig } from '../../src/core.config';
import { type CoreDatabase, openCoreDatabase } from '../../src/database/core-database';
import type { UpdateMessage } from '../../src/modules/core-update/launcher.protocol';
import type { AppSupervisor } from '../../src/modules/marketplace/app-process.supervisor';
import { createInstanceSettingRepository } from '../../src/modules/settings/instance-setting.repository';
import type { TestApp } from './test-app';

export const TEST_PASSWORD = 'correct horse battery';

/** The version of the core under test: the packages of its tests are built for it. */
export const TEST_CORE_VERSION = '0.11.0';

export const TEST_DATABASE_CONFIG = {
  databasePath: IN_MEMORY_DATABASE,
  migrationsFolder: resolve(import.meta.dirname, '../../drizzle'),
  // Argon2 at its smallest: a test registers accounts in each of its cases.
  passwordHashing: { memoryCost: 8, timeCost: 1, parallelism: 1 },
} satisfies Partial<CoreConfig>;

export interface TestCoreOptions {
  /** More configuration (where installed apps live...). */
  config?: Partial<CoreConfig>;
  /** Where it logs: nowhere by default. */
  logger?: Logger;
  /** Its outbound HTTP to apps. */
  fetch?: typeof globalThis.fetch;
  /** Its outbound HTTP to app repositories. */
  repositoryFetch?: typeof globalThis.fetch;
  /** The push services browsers name. */
  pushFetch?: NonNullable<Parameters<typeof createCoreApp>[0]['pushFetch']>;
  /** Its key: random by default. */
  key?: Uint8Array;
  /** How it copies a backup: in a worker thread by default. */
  backupRunner?: NonNullable<Parameters<typeof createCoreApp>[0]['backupRunner']>;
  /** How it stops to be started again on a restored backup. */
  restart?: () => void;
  /** Its public URL names `localhost` rather than `127.0.0.1`. */
  localhost?: boolean;
  /** Runs the servers of the apps it installs. */
  supervisor?: Pick<AppSupervisor, 'start' | 'stop' | 'status'>;
  /** Ismou's own apps it offers: none by default. */
  builtIns?: BuiltIns;
  /**
   * Whether anyone may sign up (`open`, the default: suites register several accounts), or only
   * with an invitation, as a new platform starts (`closed`).
   */
  signUp?: 'open' | 'closed';
  /** Runs the server's background jobs (timers: fake them to drive them). */
  backgroundJobs?: boolean;
  /** The database of an earlier core (an upgrade); it stays open when this one closes. */
  database?: CoreDatabase;
  /** The launcher it tells to restart on a new version (`config.updates`). */
  launcher?: { send: (message: UpdateMessage) => void };
}

/** A core on an ephemeral port with a fresh in-memory database, serving only its API. */
export async function startTestCore({
  config: extra,
  logger,
  fetch,
  repositoryFetch,
  pushFetch,
  localhost = false,
  key,
  backupRunner,
  restart,
  supervisor,
  builtIns = { repositories: [], nativeClients: [] },
  database: earlierDatabase,
  signUp = 'open',
  backgroundJobs = false,
  launcher,
}: TestCoreOptions = {}) {
  const { database, close: closeDatabase } = earlierDatabase
    ? { database: earlierDatabase, close: () => {} }
    : openCoreDatabase({ ...TEST_DATABASE_CONFIG, ...extra });
  if (!earlierDatabase)
    createInstanceSettingRepository(database).setSignUpOpen(signUp === 'open', null);
  const named = (url: string) => (localhost ? url.replace('127.0.0.1', 'localhost') : url);
  let app: ReturnType<typeof createCoreApp> | undefined;
  const server = await startTestServer((url) => {
    const config: CoreConfig = {
      ...TEST_DATABASE_CONFIG,
      version: TEST_CORE_VERSION,
      port: 0,
      publicUrl: named(url),
      ...extra,
    };
    app = createCoreApp({
      database,
      config,
      logger,
      key,
      backupRunner,
      restart,
      fetch,
      repositoryFetch,
      pushFetch,
      supervisor,
      builtIns,
      runBackgroundJobs: backgroundJobs,
      launcher,
    });
    return app.fetch;
  });
  if (!app) throw new Error('The core did not start.');
  const { backups, devices, passwordResets, purgeRemovals, entityTools } = app;
  const url = named(server.url);
  return {
    /** Its database: what no API changes (an account withdrawing a consent). */
    database,
    /** What the background jobs do every minute. */
    purgeRemovals,
    /** The core itself, for a test serving it on other ports. */
    app,
    /** The instance's backups. */
    backups,
    /** The types' tools: Artemis's only way to run one. */
    entityTools,
    /** Where accounts are signed in: no route lists it yet. */
    devices,
    /** Links to choose a new password: no route makes one yet. */
    passwordResets,
    url,
    api: (path: string) => `${url}${path}`,
    async close() {
      await server.close();
      closeDatabase();
    },
  };
}

export type TestCore = Awaited<ReturnType<typeof startTestCore>>;

export async function register(
  core: TestCore,
  browser: TestBrowser,
  email: string,
  name = 'Ada Lovelace',
): Promise<AccountWithPermissions> {
  const response = await browser.sendJson(core.api(CORE_WEB_API_PATHS.registrations), {
    email,
    name,
    password: TEST_PASSWORD,
  });
  const { current } = (await response.json()) as CurrentAccountResponse;
  if (response.status !== 201 || !current)
    throw new Error(`Registration failed (${response.status}).`);
  return current;
}

/** Enrolls the app as an administrator does: its manifest, pasted into the core. */
export async function enrollApp(core: TestCore, admin: TestBrowser, app: TestApp) {
  const response = await admin.sendJson(core.api(CORE_WEB_API_PATHS.apps), {
    manifest: await app.manifest(),
  });
  if (response.status !== 201) {
    throw new Error(`Enrollment failed (${response.status}): ${await response.text()}`);
  }
  return (await response.json()) as EnrolledApp;
}

export interface SignInOptions {
  /** Where the app takes the browser back to. */
  returnTo?: string;
  /** What the account answers on the consent screen, if asked. */
  consent?: 'allow' | 'deny';
}

/**
 * Signs into the app as a browser does: the app pushes its request, the core signs in with its
 * session and, when consent is needed, the consent page posts the answer the account gives.
 * Returns where the browser ends up, and whether consent was asked.
 */
export async function signInToApp(
  browser: TestBrowser,
  app: TestApp,
  { returnTo = '/notes', consent = 'allow' }: SignInOptions = {},
) {
  const started = await browser.navigate(
    `${app.endpoint(APP_PROTOCOL_PATHS.signIn)}?${RETURN_TO_PARAM}=${encodeURIComponent(returnTo)}`,
  );
  const consentPage = new URL(started.url);
  const uid = consentPage.pathname.match(/^\/consent\/([^/]+)$/)?.[1];
  if (!uid) return { url: started.url, consentAsked: false };
  const path = consent === 'allow' ? CORE_INTERACTION_PATHS.consent : CORE_INTERACTION_PATHS.denial;
  const decision = await browser.request(new URL(fillPath(path, { uid }), consentPage).href, {
    method: 'POST',
  });
  const { redirectTo } = (await decision.json()) as ConsentDecisionResult;
  const { url } = await browser.navigate(redirectTo);
  return { url, consentAsked: true };
}
