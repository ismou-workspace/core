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

/** The file naming a version of the core, in its folder (`{ "version": "1.0.0" }`). */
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

/** A version's numbers and prerelease identifiers (`1.0.0-next.2`), or `undefined`. */
function partsOf(version: string) {
  const match = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?/.exec(version);
  return match
    ? { numbers: match.slice(1, 4).map(Number), prerelease: match[4]?.split('.') ?? [] }
    : undefined;
}

/**
 * Whether version `a` is a later release than `b`, in SemVer's order. As `isLaterVersion` of the
 * contracts, which the launcher doesn't depend on.
 */
export function isLater(a: string, b: string): boolean {
  const [left, right] = [partsOf(a), partsOf(b)];
  if (!left || !right) return false;
  for (let index = 0; index < 3; index++) {
    const difference = (left.numbers[index] ?? 0) - (right.numbers[index] ?? 0);
    if (difference) return difference > 0;
  }
  const [x, y] = [left.prerelease, right.prerelease];
  // A release is later than its prereleases.
  if (!x.length || !y.length) return !x.length && y.length > 0;
  // `numeric` orders numbers as numbers, and before words.
  const collator = new Intl.Collator('en', { numeric: true });
  for (let index = 0; index < Math.min(x.length, y.length); index++) {
    const order = collator.compare(x[index] ?? '', y[index] ?? '');
    if (order) return order > 0;
  }
  return x.length > y.length;
}
