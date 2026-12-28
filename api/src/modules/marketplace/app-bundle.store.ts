import { randomUUID } from 'node:crypto';
import { existsSync, realpathSync } from 'node:fs';
import { lstat, mkdir, readdir, rename, rm, symlink } from 'node:fs/promises';
import { basename, dirname, join, sep } from 'node:path';
import { APP_BUNDLE_SERVER } from '@ismou-workspace/contracts';
import { x as extract, type ReadEntry } from 'tar';

/** What a bundle may hold: files and folders, never links or devices. */
const BUNDLE_ENTRY_TYPES = new Set(['File', 'OldFile', 'ContiguousFile', 'Directory']);
/** A bundle unpacked can't grow past this (a compressed bomb). */
const MAX_UNPACKED_BYTES = 1024 * 1024 * 1024;
/** The native modules the runtime gives apps (`APP_RUNTIME`). */
export const RUNTIME_MODULES = ['better-sqlite3', 'sharp'] as const;
const BUNDLE_PREFIX = 'bundle-';
const DATA_FOLDER = 'data';

/**
 * Renames a folder, trying again a few times while the system holds it (Windows: an antivirus
 * scanning the files just unpacked).
 */
async function renameFolder(from: string, to: string) {
  for (let attempt = 0; ; attempt++) {
    try {
      await rename(from, to);
      return;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (attempt >= 10 || (code !== 'EPERM' && code !== 'EBUSY' && code !== 'EACCES')) throw error;
      await new Promise((resolve) => setTimeout(resolve, 100 * (attempt + 1)));
    }
  }
}

/** Why a bundle can't be used: shown to administrators as it is. */
export class InvalidBundleError extends Error {
  override readonly name = 'InvalidBundleError';
}

/**
 * Unpacks a downloaded bundle into `target` (replaced): files and folders only, within a size,
 * holding `required`. The runtime's modules are linked in (its `node_modules`), where its server
 * finds them. Unpacked beside `target` first: a failure leaves nothing half done. The archive is
 * removed either way.
 */
export async function unpackBundle({
  archive,
  target,
  required,
  runtimeModules,
}: {
  archive: string;
  target: string;
  required: string;
  runtimeModules: string;
}): Promise<void> {
  const staging = join(dirname(target), `staging-${randomUUID()}`);
  await mkdir(staging, { recursive: true });
  let unpacked = 0;
  let refused: string | undefined;
  try {
    await extract({
      file: archive,
      cwd: staging,
      strict: true,
      filter: (path, entry) => {
        const { type, size } = entry as ReadEntry;
        if (!BUNDLE_ENTRY_TYPES.has(type)) {
          refused ??= `The bundle holds a ${type} (${path}): files and folders only.`;
          return false;
        }
        unpacked += size ?? 0;
        if (unpacked > MAX_UNPACKED_BYTES) {
          refused ??= 'The bundle is too large once unpacked.';
          return false;
        }
        return true;
      },
    });
    if (refused) throw new InvalidBundleError(refused);
    if (!existsSync(join(staging, required))) {
      throw new InvalidBundleError(`The bundle has no ${required}.`);
    }
    await symlink(runtimeModules, join(staging, 'node_modules'), 'junction');
    await rm(target, { recursive: true, force: true });
    await renameFolder(staging, target);
  } catch (error) {
    await rm(staging, { recursive: true, force: true });
    if (error instanceof InvalidBundleError) throw error;
    throw new InvalidBundleError(
      `The bundle could not be unpacked: ${error instanceof Error ? error.message : error}`,
    );
  } finally {
    await rm(archive, { force: true });
  }
}

/** The bytes of the files under `folder`; zero when it isn't there, links not followed. */
async function folderBytes(folder: string): Promise<number> {
  const entries = await readdir(folder, { withFileTypes: true, recursive: true }).catch(() => []);
  const sizes = await Promise.all(
    entries
      .filter((entry) => entry.isFile())
      // A file may go while it is counted.
      .map(({ parentPath, name }) =>
        lstat(join(parentPath, name)).then(
          ({ size }) => size,
          () => 0,
        ),
      ),
  );
  return sizes.reduce((total, size) => total + size, 0);
}

export interface AppBundleStoreOptions {
  /** Where the apps live on disk: one folder each, holding its bundle and its data. */
  appsFolder: string;
  /** The `node_modules` folder holding the runtime's native modules (`RUNTIME_MODULES`). */
  runtimeModules: string;
}

/**
 * The folders the runtime's modules are read from: the `node_modules` folder, and with pnpm
 * (whose packages are links into its store) the store, where they and their dependencies are.
 */
function runtimeReadPaths(runtimeModules: string): string[] {
  const paths = new Set([runtimeModules]);
  const store = `${sep}node_modules${sep}.pnpm${sep}`;
  for (const name of RUNTIME_MODULES) {
    let real: string;
    try {
      real = realpathSync(join(runtimeModules, name));
    } catch {
      continue;
    }
    const index = real.indexOf(store);
    paths.add(index >= 0 ? real.slice(0, index + store.length - 1) : dirname(real));
  }
  return [...paths];
}

/**
 * The apps' files on the core's disk: `<apps folder>/<app id>/` holds its unpacked bundle
 * (`bundle-<hash>/`, the files of one version, never changed) and its data folder (`data/`,
 * where it runs and writes, kept across versions).
 */
export function createAppBundleStore({ appsFolder, runtimeModules }: AppBundleStoreOptions) {
  const appFolder = (appId: string) => join(appsFolder, appId);
  const bundleFolder = (appId: string, sha256: string) =>
    join(appFolder(appId), `${BUNDLE_PREFIX}${sha256.slice(0, 16)}`);
  const readPaths = runtimeReadPaths(runtimeModules);

  /** Removes everything of the app but its data (and the bundle to keep). */
  async function removeBundles(appId: string, keep?: string) {
    const entries = await readdir(appFolder(appId)).catch(() => []);
    await Promise.all(
      entries
        .filter((name) => name !== DATA_FOLDER && join(appFolder(appId), name) !== keep)
        .map((name) => rm(join(appFolder(appId), name), { recursive: true, force: true })),
    );
  }

  return {
    /** Whether that version of the app is unpacked already. */
    has(appId: string, sha256: string): boolean {
      return existsSync(join(bundleFolder(appId, sha256), APP_BUNDLE_SERVER));
    },

    /** Where a bundle is downloaded before being unpacked (removed by `unpack`). */
    async downloadFile(appId: string): Promise<string> {
      await mkdir(appFolder(appId), { recursive: true });
      return join(appFolder(appId), `download-${randomUUID()}.tar.gz`);
    },

    /**
     * Unpacks a downloaded bundle as that version of the app: files and folders only, inside its
     * folder, within a size. The runtime's modules are linked in (its `node_modules`), where the
     * server finds them.
     */
    async unpack(appId: string, sha256: string, archive: string): Promise<void> {
      await unpackBundle({
        archive,
        target: bundleFolder(appId, sha256),
        required: APP_BUNDLE_SERVER,
        runtimeModules,
      });
    },

    /** Every app with data on disk, the ones removed with their data kept among them. */
    async appsWithData(): Promise<string[]> {
      const names = await readdir(appsFolder).catch(() => []);
      return names.filter((appId) => existsSync(join(appFolder(appId), DATA_FOLDER)));
    },

    /** The name of that version's folder, beside the data. */
    bundleName: (sha256: string) => basename(bundleFolder('', sha256)),

    /** What the app's data takes on disk. */
    dataBytes: (appId: string) => folderBytes(join(appFolder(appId), DATA_FOLDER)),

    /** Removes the app's other versions, and what an interrupted download left. */
    prune: (appId: string, sha256: string) => removeBundles(appId, bundleFolder(appId, sha256)),

    /** Removes the app's bundles, and its data too when asked. */
    async remove(appId: string, deleteData: boolean): Promise<void> {
      if (deleteData) await rm(appFolder(appId), { recursive: true, force: true });
      else await removeBundles(appId);
    },

    /**
     * How to run that version: its server, its data folder (created), and every folder it may
     * read (its bundle, its data, the runtime's modules).
     */
    async layout(appId: string, sha256: string) {
      const bundle = bundleFolder(appId, sha256);
      const data = join(appFolder(appId), DATA_FOLDER);
      await mkdir(data, { recursive: true });
      return {
        server: join(bundle, APP_BUNDLE_SERVER),
        dataFolder: data,
        readable: [bundle, ...readPaths],
      };
    },
  };
}

export type AppBundleStore = ReturnType<typeof createAppBundleStore>;
