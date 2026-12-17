import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { CORE_RELEASES_REPOSITORY } from '@ismou-workspace/core-contracts';
import {
  originVariable,
  parseEnvironment,
  portVariable,
  webRootVariable,
} from '@ismou-workspace/server-kit';
import { z } from 'zod';
import { CORE_VERSION_FILE, LAUNCHER_VARIABLE } from './modules/core-update/launcher.protocol';

// Defaults are relative to this module, which resolves identically from `src/` and bundled `dist/`.
const CoreEnvironmentSchema = z.object({
  PORT: portVariable(4000),
  /** Public origin of the core. The OIDC issuer derives from it, so it must never change. */
  PUBLIC_URL: originVariable().default('http://localhost:4000'),
  DATABASE_PATH: z.string().min(1).default('./data/core.db'),
  /** Where the apps installed from the marketplace live: their files and their data. */
  APPS_FOLDER: z.string().min(1).default('./data/apps'),
  /**
   * The `node_modules` folder holding the native modules installed apps use (`better-sqlite3`,
   * `sharp`): the core's own.
   */
  APP_RUNTIME_MODULES: z
    .string()
    .min(1)
    .default(resolve(import.meta.dirname, '../node_modules')),
  /**
   * Runs installed apps under Node's permission model (their folders only, no processes).
   * `false` when a system refuses it.
   */
  APP_SANDBOX: z.stringbool().default(true),
  WEB_ROOT: webRootVariable(resolve(import.meta.dirname, '../../web/dist')),
  MIGRATIONS_FOLDER: z
    .string()
    .min(1)
    .default(resolve(import.meta.dirname, '../drizzle')),
  /** Where the core keeps its own versions, downloaded by its updates (the launcher's). */
  CORE_HOME: z.string().min(1).default('./data/core'),
  /** Where the core reads its releases (`CORE_RELEASE_FILE`): Ismou's repository. */
  CORE_RELEASES_URL: z.string().min(1).default(CORE_RELEASES_REPOSITORY),
  /** Set by the image's launcher (`1`), which restarts the core on its new versions. */
  [LAUNCHER_VARIABLE]: z.stringbool().default(false),
});

/**
 * The version of the core running: its folder's `version.json` (the image's, or a downloaded
 * version's), or the repository's `package.json` (development).
 */
function readCoreVersion(): string {
  for (const file of [
    resolve(import.meta.dirname, '..', CORE_VERSION_FILE),
    resolve(import.meta.dirname, '../../package.json'),
  ]) {
    try {
      const { version } = JSON.parse(readFileSync(file, 'utf8'));
      if (typeof version === 'string') return version;
    } catch {
      // Not there: the next one.
    }
  }
  return '0.0.0';
}

export interface CoreConfig {
  /** The core's version (`1.4.0`). */
  version: string;
  port: number;
  publicUrl: string;
  databasePath: string;
  migrationsFolder: string;
  /** Argon2 cost of new password hashes, lowered by tests (defaults when absent). */
  passwordHashing?: { memoryCost: number; timeCost: number; parallelism: number };
  /** Built web client to serve. Absent in tests, which only exercise the API. */
  webRoot?: string;
  /** How the core runs the apps of the marketplace. Absent in tests of other modules. */
  apps?: {
    folder: string;
    runtimeModules: string;
    sandbox: boolean;
  };
  /** How the core updates itself. Absent in tests of other modules. */
  updates?: {
    home: string;
    releasesUrl: string;
    /** It runs under the image's launcher, which restarts it on a new version. */
    launcher: boolean;
  };
}

export function loadCoreConfig(
  environment: Record<string, string | undefined> = process.env,
): CoreConfig {
  const variables = parseEnvironment(CoreEnvironmentSchema, environment);
  return {
    version: readCoreVersion(),
    port: variables.PORT,
    publicUrl: variables.PUBLIC_URL,
    databasePath: variables.DATABASE_PATH,
    migrationsFolder: variables.MIGRATIONS_FOLDER,
    webRoot: variables.WEB_ROOT,
    apps: {
      folder: resolve(variables.APPS_FOLDER),
      runtimeModules: resolve(variables.APP_RUNTIME_MODULES),
      sandbox: variables.APP_SANDBOX,
    },
    updates: {
      home: resolve(variables.CORE_HOME),
      releasesUrl: variables.CORE_RELEASES_URL,
      launcher: variables[LAUNCHER_VARIABLE] && typeof process.send === 'function',
    },
  };
}
