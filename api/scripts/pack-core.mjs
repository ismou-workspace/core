#!/usr/bin/env node
/**
 * Packs the built core for its updates (docs/architecture/core-updates.md of the SDK): its
 * bundle, a `.tar.gz` laid out like the image's `/app` (`dist/server.mjs` with its
 * `dist/backup.worker.mjs` and Artemis's `dist/prompts` and `dist/persona.md`, `drizzle/`, `web/`,
 * `version.json`; the image gives the native modules), and its release file (`ismou-release.json`)
 * naming it, with `highlights.json`, with the platform version it speaks (`PLATFORM_VERSION`: which apps run on it). Built already (`pnpm build`).
 *
 * Usage: node scripts/pack-core.mjs <output folder> --bundle-base <url> [--notes <url>]
 */
import { createHash } from 'node:crypto';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { PLATFORM_VERSION } from '@ismou-workspace/contracts';
import { CORE_RUNTIME } from '@ismou-workspace/core-contracts';
import { c as createTar } from 'tar';

const RELEASE_FILE = 'ismou-release.json';
const API = resolve(import.meta.dirname, '..');
const REPOSITORY = resolve(API, '..');

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { 'bundle-base': { type: 'string' }, notes: { type: 'string' } },
});
const [outArgument] = positionals;
const base = values['bundle-base'];
if (!outArgument || !base) {
  console.error('Usage: pack-core <output folder> --bundle-base <url> [--notes <url>]');
  process.exit(1);
}
const outFolder = resolve(outArgument);
const { version } = JSON.parse(await readFile(join(REPOSITORY, 'package.json'), 'utf8'));

// What the release changes, a few lines by language, shown before updating.
const highlights = JSON.parse(await readFile(join(REPOSITORY, 'highlights.json'), 'utf8'));

const staging = await mkdtemp(join(tmpdir(), 'ismou-core-'));
try {
  await mkdir(join(staging, 'dist'));
  for (const file of [
    'server.mjs',
    'server.mjs.map',
    'backup.worker.mjs',
    'backup.worker.mjs.map',
  ]) {
    await cp(join(API, 'dist', file), join(staging, 'dist', file));
  }
  // What Artemis reads beside the bundle: its prompts and its persona.
  await cp(join(API, 'dist', 'prompts'), join(staging, 'dist', 'prompts'), { recursive: true });
  await cp(join(API, 'dist', 'persona.md'), join(staging, 'dist', 'persona.md'));
  await cp(join(API, 'drizzle'), join(staging, 'drizzle'), { recursive: true });
  await cp(join(REPOSITORY, 'web', 'dist'), join(staging, 'web'), { recursive: true });
  await writeFile(join(staging, 'version.json'), `${JSON.stringify({ version })}\n`);

  await mkdir(outFolder, { recursive: true });
  const bundleName = `ismou-core-${version}.tar.gz`;
  const bundleFile = join(outFolder, bundleName);
  await createTar({ gzip: true, file: bundleFile, cwd: staging, portable: true }, [
    'dist',
    'drizzle',
    'web',
    'version.json',
  ]);
  const sha256 = createHash('sha256')
    .update(await readFile(bundleFile))
    .digest('hex');
  const release = {
    version,
    platform: PLATFORM_VERSION,
    runtime: CORE_RUNTIME,
    ...(values.notes ? { notes: values.notes } : {}),
    highlights,
    bundle: {
      url: new URL(bundleName, base.endsWith('/') ? base : `${base}/`).href,
      sha256,
    },
  };
  await writeFile(join(outFolder, RELEASE_FILE), `${JSON.stringify(release, null, 2)}\n`);
  console.info(
    `Ismou ${version}, speaking platform ${PLATFORM_VERSION}: ${bundleFile} (sha256 ${sha256})`,
  );
} finally {
  await rm(staging, { recursive: true, force: true });
}
