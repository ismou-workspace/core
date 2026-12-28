import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { CORE_RELEASES_REPOSITORY } from '@ismou-workspace/core-contracts';
import {
  originVariable,
  parseEnvironment,
  portVariable,
  secretKeyVariable,
  webRootVariable,
} from '@ismou-workspace/server-kit';
import { z } from 'zod';
import type { ServiceSeeds } from './modules/artemis/settings/service-settings.service';
import { CORE_VERSION_FILE, LAUNCHER_VARIABLE } from './modules/core-update/launcher.protocol';
import { DEFAULT_APP_PORTS, type PortRange } from './modules/marketplace/app-ports';

/** A variable that may be left out, or empty. */
const optionalText = () =>
  z
    .string()
    .optional()
    .transform((value) => value?.trim() || undefined);

// Defaults are relative to this module, which resolves identically from `src/` and bundled `dist/`.
const CoreEnvironmentSchema = z.object({
  PORT: portVariable(4000),
  /*
   * The keys of Artemis's outside services, set by administrators in its settings. When these
   * name one that is not set yet, Artemis starts with it (a deployment configured once).
   */
  MELIOUS_API_KEY: optionalText(),
  MISTRAL_API_KEY: optionalText(),
  BRAVE_API_KEY: optionalText(),
  OPENAI_API_KEY: optionalText(),
  EXA_API_KEY: optionalText(),
  TYPESAFE_API_KEY: optionalText(),
  ANTHROPIC_API_KEY: optionalText(),
  /** The Dormice gateway (or daemon) giving each account its sandbox, and its token. */
  DORMICE_ENDPOINT: optionalText(),
  DORMICE_API_TOKEN: optionalText(),
  /** The key sealing the services' keys in the database; by default, a file beside it. */
  SECRET_KEY: secretKeyVariable(),
  /** Public origin of the core. The OIDC issuer derives from it, so it must never change. */
  PUBLIC_URL: originVariable().default('http://localhost:4000'),
  DATABASE_PATH: z.string().min(1).default('./data/core.db'),
  /** Where backups go unless an administrator says otherwise: `backups/` beside the database. */
  BACKUP_FOLDER: optionalText(),
  /** Where the apps installed from the marketplace live: their files and their data. */
  APPS_FOLDER: z.string().min(1).default('./data/apps'),
  /**
   * The ports installed apps take, one each, when the core is reached at an IP address: publish
   * them as they are.
   */
  APP_PORTS: z
    .string()
    .regex(/^\d{1,5}-\d{1,5}$/, 'Expected a range: 8100-8149')
    .default(`${DEFAULT_APP_PORTS.first}-${DEFAULT_APP_PORTS.last}`)
    .transform((value) => {
      const [first = 0, last = 0] = value.split('-').map(Number);
      return { first, last };
    })
    .refine(({ first, last }) => first > 0 && first <= last && last < 65_536, 'Not a port range.'),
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
  /** The services Artemis starts with, when none is set yet. */
  serviceSeeds?: ServiceSeeds;
  /** `SECRET_KEY`: the key sealing secrets in the database, else a file beside it. */
  secretKey?: string;
  /** Where backups go by default; beside the database when not said. */
  backupFolder?: string;
  /** Built web client to serve. Absent in tests, which only exercise the API. */
  webRoot?: string;
  /** How the core runs the apps of the marketplace. Absent in tests of other modules. */
  apps?: {
    folder: string;
    runtimeModules: string;
    sandbox: boolean;
    /** At an IP address, the ports the apps take. */
    ports?: PortRange;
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
    backupFolder: variables.BACKUP_FOLDER && resolve(variables.BACKUP_FOLDER),
    webRoot: variables.WEB_ROOT,
    secretKey: variables.SECRET_KEY,
    serviceSeeds: {
      melious: { key: variables.MELIOUS_API_KEY },
      mistral: { key: variables.MISTRAL_API_KEY },
      brave: { key: variables.BRAVE_API_KEY },
      exa: { key: variables.EXA_API_KEY },
      typesafe: { key: variables.TYPESAFE_API_KEY },
      openai: { key: variables.OPENAI_API_KEY },
      anthropic: { key: variables.ANTHROPIC_API_KEY },
      dormice: { key: variables.DORMICE_API_TOKEN, url: variables.DORMICE_ENDPOINT },
    },
    apps: {
      folder: resolve(variables.APPS_FOLDER),
      runtimeModules: resolve(variables.APP_RUNTIME_MODULES),
      sandbox: variables.APP_SANDBOX,
      ports: variables.APP_PORTS,
    },
    updates: {
      home: resolve(variables.CORE_HOME),
      releasesUrl: variables.CORE_RELEASES_URL,
      launcher: variables[LAUNCHER_VARIABLE] && typeof process.send === 'function',
    },
  };
}
