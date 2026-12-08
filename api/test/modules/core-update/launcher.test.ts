import { type ChildProcess, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { LauncherState } from '../../../src/modules/core-update/launcher.protocol';

const LAUNCHER = resolve(import.meta.dirname, '../../../src/launcher.ts');

/**
 * A version of the core standing in for the real one: it says it listens, writes which version
 * ran, and stops when told (or when the launcher is gone).
 */
const coreScript = (version: string, body = '') => `
import { appendFileSync } from 'node:fs';
appendFileSync(process.env.RAN_FILE, '${version}\\n');
process.on('disconnect', () => process.exit(0));
process.on('SIGTERM', () => process.exit(0));
setInterval(() => {}, 1000);
${body}
process.send({ type: 'ismou:ready' });
`;

let folder: string;
let launcher: ChildProcess | undefined;

async function writeVersion(path: string, version: string, body?: string) {
  await mkdir(join(path, 'dist'), { recursive: true });
  await writeFile(join(path, 'dist/server.mjs'), coreScript(version, body));
  await writeFile(join(path, 'version.json'), JSON.stringify({ version }));
}

/**
 * An image holding 0.11.0, whose core downloads 0.11.2 into the volume once (`newVersion`: its
 * server's body) and asks to restart on it.
 */
async function setUp(newVersion = '') {
  folder = await mkdtemp(join(tmpdir(), 'ismou-launcher-'));
  const home = join(folder, 'home');
  const release = join(folder, 'release');
  const update = join(home, 'versions', '0.11.2');
  const asked = join(folder, 'asked');
  await writeVersion(
    join(folder, 'image'),
    '0.11.0',
    `import { cpSync, existsSync, writeFileSync } from 'node:fs';
if (!existsSync(${JSON.stringify(asked)})) {
  writeFileSync(${JSON.stringify(asked)}, '');
  cpSync(${JSON.stringify(release)}, ${JSON.stringify(update)}, { recursive: true });
  setTimeout(() => process.send({ type: 'ismou:update', version: '0.11.2', folder: ${JSON.stringify(update)} }), 100);
}`,
  );
  await writeVersion(release, '0.11.2', newVersion);
  await writeFile(join(folder, 'core.db'), 'before');
  launcher = spawn(process.execPath, ['--import', 'tsx', LAUNCHER], {
    stdio: 'ignore',
    env: {
      ...process.env,
      CORE_IMAGE_FOLDER: join(folder, 'image'),
      CORE_HOME: home,
      DATABASE_PATH: join(folder, 'core.db'),
      RAN_FILE: join(folder, 'ran'),
    },
  });
  return { home };
}

const readState = async (home: string) =>
  JSON.parse(await readFile(join(home, 'launcher.json'), 'utf8')) as LauncherState;
const ran = async () => (await readFile(join(folder, 'ran'), 'utf8')).trim().split('\n');

afterEach(async () => {
  launcher?.kill();
  await new Promise((done) => setTimeout(done, 300));
  await rm(folder, { recursive: true, force: true, maxRetries: 10 });
});

describe('the launcher', { timeout: 30_000 }, () => {
  it('restarts the core on the version it downloaded', async () => {
    const { home } = await setUp();
    await vi.waitFor(async () => expect((await readState(home)).lastUpdate).not.toBeNull(), {
      timeout: 20_000,
      interval: 200,
    });
    const state = await readState(home);
    expect(state.lastUpdate).toMatchObject({ from: '0.11.0', to: '0.11.2', outcome: 'updated' });
    expect(state.current?.version).toBe('0.11.2');
    expect(await ran()).toEqual(['0.11.0', '0.11.2']);
  });

  it('goes back to the previous version, and its database, when the new one fails', async () => {
    const { home } = await setUp(
      `appendFileSync(process.env.DATABASE_PATH, ' migrated'); console.error('Error: no such table'); process.exit(1);`,
    );
    await vi.waitFor(async () => expect(await ran()).toEqual(['0.11.0', '0.11.2', '0.11.0']), {
      timeout: 20_000,
      interval: 200,
    });
    const state = await readState(home);
    expect(state.lastUpdate).toMatchObject({ to: '0.11.2', outcome: 'rolled-back' });
    expect(state.lastUpdate?.error).toContain('no such table');
    expect(state.current).toBeNull();
    expect(await readFile(join(folder, 'core.db'), 'utf8')).toBe('before');
    expect(existsSync(join(home, 'backup'))).toBe(true);
  });
});
