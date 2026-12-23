import { type ChildProcess, spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { APP_PROTOCOL_PATHS, appEndpoint } from '@ismou-workspace/contracts';
import type { Logger } from '@ismou-workspace/server-kit';

/**
 * How long a server has to answer once started. Generous: the apps all start with the core, on
 * a machine that may be slow. One that exits is noticed at once, however long this is.
 */
const START_TIMEOUT_MS = 3 * 60_000;
const HEALTH_INTERVAL_MS = 200;
/** How long a server has to stop before being killed. */
const STOP_TIMEOUT_MS = 10_000;
/** A server that stopped by itself starts again, waiting longer each time: up to this many times. */
const MAX_RESTARTS = 5;
const RESTART_DELAY_MS = 1_000;
/** A server running this long without exiting has its restarts forgotten. */
const STABLE_AFTER_MS = 60_000;
/** The end of what a server wrote on its error output, kept to say why it failed. */
const ERROR_TAIL_BYTES = 2_000;
/**
 * The core's environment variables a server gets: what Node and the system need. Nothing else of
 * the core's environment reaches the apps.
 */
const INHERITED_VARIABLES = [
  'PATH',
  'SystemRoot',
  'SYSTEMROOT',
  'TZ',
  'LANG',
  'LC_ALL',
  'NODE_EXTRA_CA_CERTS',
];

/** How the core runs the server of an app. */
export interface AppProcessSpec {
  appId: string;
  /** The server's module. */
  server: string;
  /** Its working directory: the only folder it may write in. */
  dataFolder: string;
  /** The folders it may read besides (its bundle, the runtime's modules). */
  readable: readonly string[];
  /** Its public URL: it answers when its manifest does. */
  publicUrl: string;
  /** Its configuration (`PORT` is added). */
  env: Record<string, string>;
}

export type AppProcessState = 'starting' | 'running' | 'stopped' | 'failed';

export interface AppProcessStatus {
  state: AppProcessState;
  /** Why it failed, when it did. */
  error: string | null;
  /** Where it listens, on the loopback interface, while it runs. */
  port: number | undefined;
}

export interface AppSupervisorOptions {
  logger: Logger;
  /**
   * Runs each server under Node's permission model: it reads its own files and the runtime's
   * modules, writes in its data folder only, and starts no process nor worker.
   */
  sandbox?: boolean;
}

interface Supervised {
  spec: AppProcessSpec;
  status: AppProcessStatus;
  child: ChildProcess | undefined;
  /** Stopped on purpose: it isn't started again. */
  stopping: boolean;
  restarts: number;
  restartTimer: NodeJS.Timeout | undefined;
  stableTimer: NodeJS.Timeout | undefined;
}

/** A free port of the loopback interface, as the system gives one. */
function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      server.close(() => resolve(port));
    });
  });
}

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function inheritedEnvironment(): Record<string, string> {
  const env: Record<string, string> = {};
  for (const name of INHERITED_VARIABLES) {
    const value = process.env[name];
    if (value !== undefined) env[name] = value;
  }
  return env;
}

function permissionFlags(spec: AppProcessSpec): string[] {
  return [
    '--permission',
    ...[spec.dataFolder, ...spec.readable].map((path) => `--allow-fs-read=${path}`),
    `--allow-fs-write=${spec.dataFolder}`,
    // Native modules (SQLite, images), and the network (the core, the services it calls).
    '--allow-addons',
    '--allow-net',
  ];
}

/**
 * Runs the servers of the apps the core installed, as processes of its own: each on a port of
 * the loopback interface, started again when it stops by itself, stopped with the core.
 */
export function createAppSupervisor({ logger, sandbox = true }: AppSupervisorOptions) {
  const supervised = new Map<string, Supervised>();

  /** Starts the server once; resolves when it answers, rejects when it exits or never answers. */
  async function launch(entry: Supervised): Promise<void> {
    const { spec } = entry;
    const port = await freePort();
    const args = ['--enable-source-maps', ...(sandbox ? permissionFlags(spec) : []), spec.server];
    const child = spawn(process.execPath, args, {
      cwd: spec.dataFolder,
      env: { ...inheritedEnvironment(), ...spec.env, PORT: String(port) },
      // The IPC channel closes with the core, however it goes: the server then stops itself.
      stdio: ['ignore', 'inherit', 'pipe', 'ipc'],
      windowsHide: true,
    });
    entry.child = child;
    entry.status = { state: 'starting', error: null, port };
    let errorTail = '';
    child.stderr?.on('data', (chunk: Buffer) => {
      process.stderr.write(chunk);
      errorTail = (errorTail + chunk.toString()).slice(-ERROR_TAIL_BYTES);
    });
    const exited = new Promise<string>((resolve) => {
      child.once('exit', (code, signal) => {
        const reason = errorTail.trim() || `Its server exited (${signal ?? `code ${code}`}).`;
        if (entry.child === child) {
          entry.child = undefined;
          clearTimeout(entry.stableTimer);
          onExit(entry, reason);
        }
        resolve(reason);
      });
      child.once('error', (error) => {
        // Never spawned: no exit follows.
        if (entry.child === child) entry.child = undefined;
        resolve(error.message);
      });
    });

    const health = new URL(appEndpoint(spec.publicUrl, APP_PROTOCOL_PATHS.manifest));
    health.protocol = 'http:';
    health.host = `127.0.0.1:${port}`;
    const deadline = Date.now() + START_TIMEOUT_MS;
    let answered = false;
    let exitReason: string | undefined;
    void exited.then((reason) => {
      exitReason = reason;
    });
    while (!answered && exitReason === undefined && Date.now() < deadline) {
      await delay(HEALTH_INTERVAL_MS);
      answered = await fetch(health, { signal: AbortSignal.timeout(2_000) }).then(
        (response) => response.ok,
        () => false,
      );
    }
    if (exitReason !== undefined) throw new Error(exitReason);
    if (!answered) {
      child.kill('SIGKILL');
      throw new Error(`Its server did not answer within ${START_TIMEOUT_MS / 1000} seconds.`);
    }
    if (entry.child !== child) throw new Error('It was stopped.');
    entry.status = { state: 'running', error: null, port };
    entry.stableTimer = setTimeout(() => {
      entry.restarts = 0;
    }, STABLE_AFTER_MS);
    logger.info({ app: spec.appId, port }, 'App started');
  }

  /** A server exited: started again, unless stopped on purpose or exiting again and again. */
  function onExit(entry: Supervised, reason: string) {
    if (entry.stopping) {
      entry.status = { state: 'stopped', error: null, port: undefined };
      return;
    }
    // Still starting: whoever launched it hears of it.
    if (entry.status.state === 'starting') return;
    logger.warn({ app: entry.spec.appId, reason }, 'App exited');
    restartOrFail(entry, reason);
  }

  /** Starts the server again after a while, or gives up after `MAX_RESTARTS`. */
  function restartOrFail(entry: Supervised, reason: string) {
    if (entry.restarts >= MAX_RESTARTS) {
      entry.status = { state: 'failed', error: reason, port: undefined };
      logger.error({ app: entry.spec.appId, reason }, 'App keeps exiting: not started again');
      return;
    }
    const wait = RESTART_DELAY_MS * 2 ** entry.restarts;
    entry.restarts += 1;
    entry.status = { state: 'starting', error: reason, port: undefined };
    entry.restartTimer = setTimeout(() => {
      launch(entry).catch((error: Error) => {
        if (!entry.stopping) restartOrFail(entry, error.message);
      });
    }, wait);
  }

  function stopChild(entry: Supervised): Promise<void> {
    entry.stopping = true;
    clearTimeout(entry.restartTimer);
    clearTimeout(entry.stableTimer);
    const { child } = entry;
    if (!child || child.exitCode !== null) {
      entry.child = undefined;
      entry.status = { state: 'stopped', error: null, port: undefined };
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      const kill = setTimeout(() => child.kill('SIGKILL'), STOP_TIMEOUT_MS);
      child.once('exit', () => {
        clearTimeout(kill);
        entry.status = { state: 'stopped', error: null, port: undefined };
        resolve();
      });
      child.kill('SIGTERM');
    });
  }

  return {
    /**
     * Starts an app's server, after stopping the one running for it. Resolves once it answers;
     * rejects with why it didn't (it is then `failed`).
     */
    async start(spec: AppProcessSpec): Promise<void> {
      const previous = supervised.get(spec.appId);
      if (previous) await stopChild(previous);
      const entry: Supervised = {
        spec,
        status: { state: 'starting', error: null, port: undefined },
        child: undefined,
        stopping: false,
        restarts: 0,
        restartTimer: undefined,
        stableTimer: undefined,
      };
      supervised.set(spec.appId, entry);
      try {
        await launch(entry);
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        // Stopped while starting (uninstalled, updated again): not a failure.
        if (entry.stopping) throw new Error('It was stopped while starting.');
        if (entry.child) await stopChild(entry);
        entry.status = { state: 'failed', error: reason, port: undefined };
        logger.warn({ app: spec.appId, reason }, 'App failed to start');
        throw new Error(reason);
      }
    },

    /** Stops an app's server, and forgets it. */
    async stop(appId: string): Promise<void> {
      const entry = supervised.get(appId);
      if (!entry) return;
      await stopChild(entry);
      supervised.delete(appId);
    },

    /** Asks every server to stop (the core stops): they finish their requests and exit. */
    stopAll() {
      for (const entry of supervised.values()) {
        entry.stopping = true;
        clearTimeout(entry.restartTimer);
        clearTimeout(entry.stableTimer);
        entry.child?.kill('SIGTERM');
      }
    },

    status(appId: string): AppProcessStatus | undefined {
      return supervised.get(appId)?.status;
    },
  };
}

export type AppSupervisor = ReturnType<typeof createAppSupervisor>;
