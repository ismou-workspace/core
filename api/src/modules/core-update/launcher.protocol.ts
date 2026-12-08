/*
 * What the launcher (src/launcher.ts) and the core it runs say to each other, over the IPC
 * channel of the core's process, and keep in the volume. No dependency: the launcher, bundled on
 * its own, stays small and unchanged for as long as the image is.
 */

/** The core listens: the launcher takes it as started. */
export const READY_MESSAGE = 'ismou:ready';

/** The core asks to restart on the version it unpacked into `folder`. */
export const UPDATE_MESSAGE = 'ismou:update';

export interface ReadyMessage {
  type: typeof READY_MESSAGE;
}

export interface UpdateMessage {
  type: typeof UPDATE_MESSAGE;
  version: string;
  /** The version's folder, under `versionsFolder(home)`: laid out like the image's `/app`. */
  folder: string;
}

/** The environment variable telling the core it runs under the launcher (`1`). */
export const LAUNCHER_VARIABLE = 'ISMOU_LAUNCHER';

/** The server of a version of the core, from its folder (the image's `/app`, or a download). */
export const CORE_SERVER = 'dist/server.mjs';

/** The file naming a version of the core, in its folder (`{ "version": "0.11.0" }`). */
export const CORE_VERSION_FILE = 'version.json';

/** A version of the core the launcher runs. */
export interface CoreVersion {
  version: string;
  folder: string;
}

/** How the last restart on a new version went. */
export interface LastUpdate {
  from: string;
  to: string;
  outcome: 'updated' | 'rolled-back';
  /** Why the new version didn't start: the end of its error output. */
  error: string | null;
  at: string;
}

/** What the launcher keeps in the volume (`stateFile(home)`). */
export interface LauncherState {
  /** The downloaded version to run, unless the image holds a later one; `null`: the image's. */
  current: CoreVersion | null;
  lastUpdate: LastUpdate | null;
}

export const stateFile = (home: string) => `${home}/launcher.json`;
export const versionsFolder = (home: string) => `${home}/versions`;

/** The numbers of a version (`0.11.2-rc.1` → 0, 11, 2), or `undefined`. */
function numbersOf(version: string): number[] | undefined {
  const match = /^(\d+)\.(\d+)\.(\d+)/.exec(version);
  return match ? match.slice(1).map(Number) : undefined;
}

/** Whether version `a` is a later release than `b` (numbers only). */
export function isLater(a: string, b: string): boolean {
  const [left, right] = [numbersOf(a), numbersOf(b)];
  if (!left || !right) return false;
  for (let index = 0; index < 3; index++) {
    const difference = (left[index] ?? 0) - (right[index] ?? 0);
    if (difference) return difference > 0;
  }
  return false;
}
