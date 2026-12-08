/**
 * The launcher (docs/architecture/core-updates.md of the SDK): what the core's image starts. It
 * runs the latest version of the core it has, the image's own (`/app`) or one the core
 * downloaded into the volume (`CORE_HOME/versions/<version>`), as a process of its own, and
 * keeps it running. When the core asks (`UPDATE_MESSAGE`), it stops it, keeps a copy of its
 * database, and starts the new version; if that doesn't start, it puts the database back and
 * starts the previous version again, recording why (`LauncherState.lastUpdate`).
 *
 * Bundled on its own (`dist/launcher.mjs`), with no dependency: it stays as the image made it.
 */
import { type ChildProcess, spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import {
  CORE_SERVER,
  CORE_VERSION_FILE,
  type CoreVersion,
  isLater,
  LAUNCHER_VARIABLE,
  type LastUpdate,
  type LauncherState,
  READY_MESSAGE,
  stateFile,
  UPDATE_MESSAGE,
  type UpdateMessage,
  versionsFolder,
} from './modules/core-update/launcher.protocol';

/** The image's own version of the core: the folder holding this file's `dist/` (`/app`). */
const IMAGE_FOLDER = resolve(process.env.CORE_IMAGE_FOLDER ?? join(import.meta.dirname, '..'));
const HOME = resolve(process.env.CORE_HOME ?? './data/core');
const DATABASE = resolve(process.env.DATABASE_PATH ?? './data/core.db');
/** How long a version has to listen once started (its migrations run first). */
const START_TIMEOUT_MS = 3 * 60_000;
/** How long the core has to stop (its apps stop with it) before being killed. */
const STOP_TIMEOUT_MS = 30_000;
/** A core exiting by itself starts again, waiting longer each time, up to this. */
const MAX_RESTART_DELAY_MS = 30_000;
/** A downloaded version failing this many times in a row gives way to the image's. */
const MAX_FAILED_STARTS = 3;
/** The end of what the core wrote on its error output, kept to say why it failed. */
const ERROR_TAIL_BYTES = 4_000;

const log = (message: string) =>
  process.stdout.write(`${JSON.stringify({ name: 'launcher', time: Date.now(), msg: message })}\n`);

function readState(): LauncherState {
  try {
    return JSON.parse(readFileSync(stateFile(HOME), 'utf8')) as LauncherState;
  } catch {
    return { current: null, lastUpdate: null };
  }
}

async function writeState(state: LauncherState) {
  mkdirSync(HOME, { recursive: true });
  await writeFile(stateFile(HOME), `${JSON.stringify(state, null, 2)}\n`);
}

function versionOf(folder: string): string {
  try {
    const { version } = JSON.parse(readFileSync(join(folder, CORE_VERSION_FILE), 'utf8'));
    return typeof version === 'string' ? version : '0.0.0';
  } catch {
    return '0.0.0';
  }
}

const image: CoreVersion = { version: versionOf(IMAGE_FOLDER), folder: IMAGE_FOLDER };

/** The version to run: the one downloaded, unless the image holds a later one (pulled since). */
function latest(state: LauncherState): CoreVersion {
  const { current } = state;
  if (
    current &&
    existsSync(join(current.folder, CORE_SERVER)) &&
    isLater(current.version, image.version)
  ) {
    return current;
  }
  return image;
}

/** Removes the downloaded versions but `keep` (and what interrupted downloads left). */
function pruneVersions(keep: CoreVersion | null) {
  const folder = versionsFolder(HOME);
  for (const name of existsSync(folder) ? readdirSync(folder) : []) {
    if (keep && join(folder, name) === resolve(keep.folder)) continue;
    rmSync(join(folder, name), { recursive: true, force: true });
  }
  for (const name of existsSync(HOME) ? readdirSync(HOME) : []) {
    if (name.startsWith('download-')) rmSync(join(HOME, name), { force: true });
  }
}

/** The database's files: SQLite keeps a journal beside it while open. */
const databaseFiles = () => [DATABASE, `${DATABASE}-wal`, `${DATABASE}-shm`];
const backupFolder = () => join(HOME, 'backup');

/** Copies the database (the core stopped) before a new version migrates it. */
function backUpDatabase() {
  rmSync(backupFolder(), { recursive: true, force: true });
  mkdirSync(backupFolder(), { recursive: true });
  for (const file of databaseFiles()) {
    if (existsSync(file)) copyFileSync(file, join(backupFolder(), basename(file)));
  }
}

/** Puts the database back as it was before the new version touched it. */
function restoreDatabase() {
  for (const file of databaseFiles()) {
    const copy = join(backupFolder(), basename(file));
    if (existsSync(copy)) copyFileSync(copy, file);
    else rmSync(file, { force: true });
  }
}

interface Running {
  version: CoreVersion;
  child: ChildProcess;
  /** The end of its error output. */
  errors: () => string;
  /** Resolves once it listens (`true`), or exits or never does in time (`false`). */
  ready: Promise<boolean>;
  exited: Promise<number | null>;
}

let running: Running | undefined;
/** The launcher is stopping (the container is): the core isn't started again. */
let stopping = false;
/** Switching versions: the core's exit is expected. */
let switching = false;

function start(version: CoreVersion): Running {
  log(`Starting Ismou ${version.version} from ${version.folder}`);
  const child = spawn(
    process.execPath,
    ['--enable-source-maps', join(version.folder, CORE_SERVER)],
    {
      stdio: ['ignore', 'inherit', 'pipe', 'ipc'],
      env: {
        ...process.env,
        [LAUNCHER_VARIABLE]: '1',
        WEB_ROOT: join(version.folder, 'web'),
        MIGRATIONS_FOLDER: join(version.folder, 'drizzle'),
        // Every version runs the apps on the image's native modules.
        APP_RUNTIME_MODULES: join(IMAGE_FOLDER, 'node_modules'),
        CORE_HOME: HOME,
      },
    },
  );
  let tail = '';
  child.stderr?.on('data', (chunk: Buffer) => {
    process.stderr.write(chunk);
    tail = (tail + chunk.toString()).slice(-ERROR_TAIL_BYTES);
  });
  const exited = new Promise<number | null>((resolve) => child.once('exit', resolve));
  const ready = new Promise<boolean>((resolve) => {
    const timer = setTimeout(() => resolve(false), START_TIMEOUT_MS);
    child.on('message', (message: { type?: string }) => {
      if (message?.type === READY_MESSAGE) {
        clearTimeout(timer);
        resolve(true);
      }
    });
    void exited.then(() => {
      clearTimeout(timer);
      resolve(false);
    });
  });
  child.on('message', (message: Partial<UpdateMessage>) => {
    if (message?.type === UPDATE_MESSAGE && message.version && message.folder) {
      void switchTo({ version: message.version, folder: message.folder });
    }
  });
  const entry: Running = { version, child, errors: () => tail.trim(), ready, exited };
  void exited.then((code) => {
    if (running === entry && !switching && !stopping) void restart(entry, code);
  });
  return entry;
}

/** Stops the core: its apps stop with it. */
async function stop(entry: Running) {
  if (entry.child.exitCode !== null || entry.child.signalCode !== null) return;
  entry.child.kill('SIGTERM');
  const timer = setTimeout(() => entry.child.kill('SIGKILL'), STOP_TIMEOUT_MS);
  await entry.exited;
  clearTimeout(timer);
}

let failedStarts = 0;

/** The core exited by itself: started again, later each time; a failing download gives way. */
async function restart(entry: Running, code: number | null) {
  failedStarts += 1;
  log(`Ismou ${entry.version.version} exited (${code}); starting it again`);
  let version = entry.version;
  if (version !== image && failedStarts >= MAX_FAILED_STARTS) {
    log(`Ismou ${version.version} keeps failing: back to the image's ${image.version}`);
    version = image;
    await writeState({ ...readState(), current: null });
  }
  const wait = Math.min(1000 * 2 ** (failedStarts - 1), MAX_RESTART_DELAY_MS);
  await new Promise((resolve) => setTimeout(resolve, wait));
  if (stopping) return;
  running = start(version);
  if (await running.ready) failedStarts = 0;
}

/** Restarts the core on a new version, or back on the one it ran if that doesn't start. */
async function switchTo(next: CoreVersion) {
  const previous = running;
  if (!previous || switching || stopping) return;
  if (resolve(next.folder).indexOf(resolve(versionsFolder(HOME))) !== 0) {
    log(`Refused to run ${next.folder}: not a downloaded version`);
    return;
  }
  switching = true;
  try {
    log(`Updating Ismou ${previous.version.version} → ${next.version}`);
    await stop(previous);
    backUpDatabase();
    running = start(next);
    const started = await running.ready;
    const lastUpdate: LastUpdate = {
      from: previous.version.version,
      to: next.version,
      outcome: started ? 'updated' : 'rolled-back',
      error: started ? null : running.errors() || 'It did not start in time.',
      at: new Date().toISOString(),
    };
    if (started) {
      await writeState({ current: next, lastUpdate });
      pruneVersions(next);
      log(`Ismou ${next.version} runs`);
      return;
    }
    log(`Ismou ${next.version} did not start: back to ${previous.version.version}`);
    await stop(running);
    restoreDatabase();
    await writeState({ ...readState(), lastUpdate });
    running = start(previous.version);
    await running.ready;
  } finally {
    switching = false;
  }
}

function shutdown(signal: NodeJS.Signals) {
  stopping = true;
  const entry = running;
  if (!entry) process.exit(0);
  log(`Received ${signal}, stopping Ismou`);
  entry.child.kill(signal);
  void entry.exited.then((code) => process.exit(code ?? 0));
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

const state = readState();
const first = latest(state);
if (first === image && state.current) {
  // The image holds a later version than the one downloaded (it was pulled since).
  await writeState({ ...state, current: null });
}
pruneVersions(first === image ? null : first);
running = start(first);
