import { open } from 'node:fs/promises';
import SQLite from 'better-sqlite3';

/* The databases of a backup: copied while written to, and cleared of what opens a session. */

const HEADER = 'SQLite format 3\u0000';

/** Whether the file is a SQLite database. */
export async function isDatabase(path: string): Promise<boolean> {
  let file: Awaited<ReturnType<typeof open>> | undefined;
  try {
    file = await open(path, 'r');
    const { buffer, bytesRead } = await file.read(Buffer.alloc(HEADER.length), 0, HEADER.length, 0);
    return buffer.toString('latin1', 0, bytesRead) === HEADER;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false;
    throw error;
  } finally {
    await file?.close();
  }
}

export function withDatabase<T>(
  path: string,
  run: (database: SQLite.Database) => T,
  options?: SQLite.Options,
): T {
  const database = new SQLite(path, { fileMustExist: true, ...options });
  try {
    database.pragma('busy_timeout = 30000');
    return run(database);
  } finally {
    database.close();
  }
}

/** A consistent copy, the database still being written to. */
export function copyDatabase(source: string, destination: string, options?: SQLite.Options) {
  withDatabase(source, (database) => database.prepare('VACUUM INTO ?').run(destination), options);
}

export function hasTable(database: SQLite.Database, table: string): boolean {
  const found = database
    .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?")
    .get(table);
  return found !== undefined;
}

export function quickCheck(database: SQLite.Database, name: string) {
  const result = database.pragma('quick_check', { simple: true });
  if (result !== 'ok') throw new Error(`${name} is damaged: ${String(result)}`);
}

/** The core's tables holding who is signed in: nobody comes back in through a backup. */
const CORE_SESSION_TABLES = [
  'browser_sessions',
  'oidc_records',
  'native_devices',
  'native_session_codes',
  'native_sessions',
  'password_resets',
  'push_subscriptions',
];
/** The same of an app built on the platform (`platformTables`). */
const APP_SESSION_TABLES = ['app_sessions', 'app_sign_in_attempts'];

function clear(database: SQLite.Database, tables: readonly string[]) {
  for (const table of tables) {
    if (hasTable(database, table)) database.prepare(`DELETE FROM "${table}"`).run();
  }
}

export const clearCoreSessions = (database: SQLite.Database) =>
  clear(database, CORE_SESSION_TABLES);

/**
 * In an app's database: forgets its sessions, and passes its signing key (`app_keys`, in the
 * clear there) through `seal` or `open`, so that a backup never holds it as it is.
 */
export function rewriteAppSecrets(database: SQLite.Database, rewrite: (value: string) => string) {
  clear(database, APP_SESSION_TABLES);
  if (!hasTable(database, 'app_keys')) return;
  const rows = database.prepare('SELECT kid, private_jwk AS jwk FROM app_keys').all() as {
    kid: string;
    jwk: string;
  }[];
  const update = database.prepare('UPDATE app_keys SET private_jwk = ? WHERE kid = ?');
  for (const { kid, jwk } of rows) update.run(rewrite(jwk), kid);
}
