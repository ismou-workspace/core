import { randomUUID } from 'node:crypto';
import { mkdir, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { isLaterVersion } from '@ismou-workspace/contracts';
import {
  CORE_RELEASE_FILE,
  CORE_RUNTIME,
  type CoreRelease,
  CoreReleaseSchema,
  type CoreStatus,
  type CoreUpdateApp,
  type CoreUpdateState,
} from '@ismou-workspace/core-contracts';
import type { Logger } from '@ismou-workspace/server-kit';
import { HTTPException } from 'hono/http-exception';
import type { RecordActivity } from '../activity/activity-log.service';
import { InvalidBundleError, unpackBundle } from '../marketplace/app-bundle.store';
import {
  AppPackageUnavailableError,
  downloadVerified,
  parseRepositoryJson,
  readRepositoryJson,
} from '../marketplace/app-package.gateway';
import {
  CORE_SERVER,
  type LauncherState,
  stateFile,
  UPDATE_MESSAGE,
  type UpdateMessage,
  versionsFolder,
} from './launcher.protocol';

/** Releases come rarely: the repository is read again after this long (or when asked). */
const RELEASE_TTL_MS = 10 * 60 * 1000;

const NO_LAUNCHER = 'This Ismou runs without its launcher: update it as it was installed.';

type Release = { release: CoreRelease } | { unavailable: string };

export interface CoreUpdateServiceOptions {
  /** The version running. */
  version: string;
  /** Where downloaded versions go (`CORE_HOME`); where the launcher keeps its state. */
  home: string;
  /** The repository the core reads its releases from (`CORE_RELEASE_FILE`). */
  releasesUrl: string;
  /** The image's native modules, linked into each version (`node_modules`). */
  runtimeModules: string;
  /** Outbound HTTP to the releases (the public Internet). */
  fetch: typeof globalThis.fetch;
  /**
   * Tells the launcher to restart on a downloaded version; `undefined` when the core runs
   * without it (`pnpm start`): it can't update itself then.
   */
  launcher: { send: (message: UpdateMessage) => void } | undefined;
  /** The installed apps: never updated together with the core. */
  apps: {
    busy: () => boolean;
    /** What a core speaking that platform version would do to the installed apps. */
    planFor: (platform: string) => Promise<CoreUpdateApp[]>;
  };
  /** Why the core can't restart now (a backup or a restore is running). */
  blocked?: () => string | null;
  recordActivity: RecordActivity;
  logger: Logger;
  now?: () => number;
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/**
 * The core's updates (docs/architecture/core-updates.md): the latest release of Ismou, read from
 * its repository, downloaded and unpacked into the volume; the launcher then restarts the core
 * on it, and goes back to this version if it doesn't start.
 */
export function createCoreUpdateService({
  version,
  home,
  releasesUrl,
  runtimeModules,
  fetch,
  launcher,
  apps,
  blocked = () => null,
  recordActivity,
  logger,
  now = () => Date.now(),
}: CoreUpdateServiceOptions) {
  let cached: { release: Release; readAt: number } | undefined;
  let update: { state: CoreUpdateState; version: string | null; error: string | null } = {
    state: 'idle',
    version: null,
    error: null,
  };

  async function readRelease(fresh: boolean): Promise<Release> {
    if (!fresh && cached && now() - cached.readAt < RELEASE_TTL_MS) return cached.release;
    let release: Release;
    try {
      const json = await readRepositoryJson(fetch, releasesUrl, CORE_RELEASE_FILE);
      release = { release: parseRepositoryJson(CoreReleaseSchema, json, CORE_RELEASE_FILE) };
    } catch (error) {
      if (!(error instanceof AppPackageUnavailableError)) throw error;
      release = { unavailable: error.message };
    }
    cached = { release, readAt: now() };
    return release;
  }

  async function lastUpdate(): Promise<CoreStatus['lastUpdate']> {
    try {
      const state = JSON.parse(await readFile(stateFile(home), 'utf8')) as LauncherState;
      return state.lastUpdate ?? null;
    } catch {
      return null;
    }
  }

  /** What the release offers this core: newer, runnable on this image, or why not. */
  async function releaseStatus(release: Release): Promise<CoreStatus['release']> {
    if ('unavailable' in release) return { status: 'unavailable', reason: release.unavailable };
    const offered = release.release;
    if (!isLaterVersion(offered.version, version)) return { status: 'up-to-date' };
    if (offered.runtime !== CORE_RUNTIME) {
      return {
        status: 'unavailable',
        reason: `Ismou ${offered.version} needs a new image (runtime ${offered.runtime}, this one gives ${CORE_RUNTIME}): pull ghcr.io/ismou-workspace/core:${offered.version} and recreate the container.`,
      };
    }
    return {
      status: 'available',
      version: offered.version,
      notes: offered.notes ?? null,
      ...(offered.highlights && { highlights: offered.highlights }),
      apps: await apps.planFor(offered.platform),
    };
  }

  /** Downloads and unpacks the release, then has the launcher restart on it. */
  async function install(release: CoreRelease, send: (message: UpdateMessage) => void) {
    const folder = resolve(versionsFolder(home), release.version);
    try {
      await mkdir(versionsFolder(home), { recursive: true });
      const archive = join(home, `download-${randomUUID()}.tar.gz`);
      await downloadVerified(fetch, release.bundle.url, {
        sha256: release.bundle.sha256,
        name: CORE_RELEASE_FILE,
        file: archive,
      });
      update = { ...update, state: 'installing' };
      await unpackBundle({ archive, target: folder, required: CORE_SERVER, runtimeModules });
    } catch (error) {
      if (!(error instanceof AppPackageUnavailableError || error instanceof InvalidBundleError)) {
        logger.error({ err: error, version: release.version }, 'Unable to update the core');
      }
      update = { state: 'idle', version: null, error: messageOf(error) };
      return;
    }
    update = { ...update, state: 'restarting' };
    logger.info({ from: version, to: release.version }, 'Restarting on a new version');
    send({ type: UPDATE_MESSAGE, version: release.version, folder });
  }

  return {
    /** Whether the core is being updated: apps wait meanwhile. */
    updating: () => update.state !== 'idle',

    async status(fresh = false): Promise<CoreStatus> {
      return {
        version,
        updatable: launcher !== undefined,
        reason: launcher ? null : NO_LAUNCHER,
        release: await releaseStatus(await readRelease(fresh)),
        update,
        lastUpdate: await lastUpdate(),
      };
    },

    /**
     * Updates the core to the latest release, in the background: refused without the launcher,
     * while apps are being installed or updated, or when there is nothing to update to.
     */
    async update(updatedBy: string): Promise<CoreStatus> {
      if (!launcher) {
        throw new HTTPException(409, {
          message: NO_LAUNCHER,
        });
      }
      if (update.state !== 'idle') {
        throw new HTTPException(409, { message: 'Ismou is being updated already.' });
      }
      const reason = blocked();
      if (reason) throw new HTTPException(409, { message: reason });
      if (apps.busy()) {
        throw new HTTPException(409, {
          message: 'Apps are being installed or updated: wait until they are done.',
        });
      }
      const release = await readRelease(true);
      const status = await releaseStatus(release);
      if (status.status !== 'available' || !('release' in release)) {
        throw new HTTPException(409, {
          message: status.status === 'unavailable' ? status.reason : 'Ismou is up to date already.',
        });
      }
      update = { state: 'downloading', version: release.release.version, error: null };
      recordActivity({
        action: 'admin:core-updated',
        accountId: updatedBy,
        details: { from: version, to: release.release.version },
      });
      void install(release.release, launcher.send);
      return this.status();
    },
  };
}

export type CoreUpdateService = ReturnType<typeof createCoreUpdateService>;
