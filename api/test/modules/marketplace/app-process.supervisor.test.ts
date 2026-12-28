import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createSilentLogger } from '@ismou-workspace/server-kit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  type AppProcessSpec,
  type AppSupervisor,
  createAppSupervisor,
} from '../../../src/modules/marketplace/app-process.supervisor';

/** A server as an app's bundle holds one: it answers its manifest, and a few test paths. */
const SERVER = `
import { createServer } from 'node:http';
import { writeFileSync } from 'node:fs';
const base = new URL(process.env.PUBLIC_URL).pathname.replace(/\\/$/, '');
createServer((request, response) => {
  if (request.url === base + '/.well-known/ismou/app.json') return response.end('{}');
  if (request.url === base + '/crash') return response.end(() => setTimeout(() => process.exit(1), 20));
  if (request.url === base + '/write') {
    try { writeFileSync(process.env.TARGET, 'x'); return response.end('written'); }
    catch (error) { return response.end(error.code); }
  }
  response.end(JSON.stringify({ cwd: process.cwd(), secret: process.env.CORE_SECRET ?? null }));
}).listen(Number(process.env.PORT), '127.0.0.1');
`;

let folder: string;
let supervisor: AppSupervisor;

async function spec(server = SERVER, env: Record<string, string> = {}): Promise<AppProcessSpec> {
  const bundle = join(folder, 'bundle');
  const data = join(folder, 'data');
  await mkdir(bundle, { recursive: true });
  await mkdir(data, { recursive: true });
  await writeFile(join(bundle, 'server.mjs'), server);
  return {
    appId: 'notes',
    server: join(bundle, 'server.mjs'),
    dataFolder: data,
    readable: [bundle],
    publicUrl: 'http://notes.ismou.test',
    env: { PUBLIC_URL: 'http://notes.ismou.test', ...env },
  };
}

const call = async (path: string) => {
  const port = supervisor.status('notes')?.port;
  return (await fetch(`http://127.0.0.1:${port}${path}`)).text();
};

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'ismou-supervisor-'));
  supervisor = createAppSupervisor({ logger: createSilentLogger() });
});

afterEach(async () => {
  await supervisor.stop('notes');
  await rm(folder, { recursive: true, force: true });
});

// Real processes: the first one starts slowly on some systems.
describe('the app supervisor', { timeout: 20_000 }, () => {
  it('runs a server in its data folder, with its configuration only', async () => {
    process.env.CORE_SECRET = 'not for apps';
    try {
      await supervisor.start(await spec());
    } finally {
      delete process.env.CORE_SECRET;
    }
    expect(supervisor.status('notes')).toMatchObject({ state: 'running', error: null });
    expect(JSON.parse(await call('/'))).toEqual({ cwd: join(folder, 'data'), secret: null });
  });

  it('lets it write in its data folder only', async () => {
    await supervisor.start(await spec(SERVER, { TARGET: join(folder, 'data', 'notes.db') }));
    expect(await call('/write')).toBe('written');
    await supervisor.start(await spec(SERVER, { TARGET: join(folder, 'bundle', 'server.mjs') }));
    expect(await call('/write')).toBe('ERR_ACCESS_DENIED');
  });

  it('starts it again when it exits by itself', async () => {
    await supervisor.start(await spec());
    const before = supervisor.status('notes')?.port;
    await call('/crash');
    await vi.waitFor(
      () => {
        expect(supervisor.status('notes')).toMatchObject({ state: 'running' });
        expect(supervisor.status('notes')?.port).not.toBe(before);
      },
      { timeout: 10_000, interval: 100 },
    );
  });

  it('says why a server does not start', async () => {
    await expect(
      supervisor.start(await spec("console.error('No database here.'); process.exit(3);")),
    ).rejects.toThrow('No database here.');
    expect(supervisor.status('notes')).toMatchObject({
      state: 'failed',
      error: 'No database here.',
    });
  });

  it('stops it', async () => {
    await supervisor.start(await spec());
    const port = supervisor.status('notes')?.port;
    await supervisor.stop('notes');
    expect(supervisor.status('notes')).toBeUndefined();
    await expect(fetch(`http://127.0.0.1:${port}/`)).rejects.toThrow();
  });
});
