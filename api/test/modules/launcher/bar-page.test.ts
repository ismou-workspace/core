import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createTestBrowser } from '@ismou-workspace/test-kit';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SAMPLE_MANIFEST, startTestApp, type TestApp } from '../../support/test-app';
import { enrollApp, register, startTestCore, type TestCore } from '../../support/test-core';

let folder: string;
let core: TestCore;
let app: TestApp;

beforeEach(async () => {
  folder = mkdtempSync(join(tmpdir(), 'ismou-web-'));
  writeFileSync(join(folder, 'index.html'), '<!doctype html><p>the core</p>');
  writeFileSync(join(folder, 'bar.html'), '<!doctype html><p>the bar</p>');
  core = await startTestCore({ config: { webRoot: folder } });
  const admin = createTestBrowser();
  await register(core, admin, 'ada@example.com');
  app = await startTestApp(core.url, {
    manifest: { ...SAMPLE_MANIFEST, types: [], permissions: ['account:read'] },
  });
  await enrollApp(core, admin, app);
});

afterEach(async () => {
  await app.close();
  await core.close();
  rmSync(folder, { recursive: true, force: true });
});

async function pageAt(path: string) {
  const response = await fetch(core.api(path));
  return {
    body: await response.text(),
    frame: response.headers.get('x-frame-options'),
    policy: response.headers.get('content-security-policy') ?? '',
  };
}

describe('the pages of the core', () => {
  it.each(['/bar', '/bar/signed-in'])('lets apps frame %s, a bundle of its own', async (path) => {
    const { body, frame, policy } = await pageAt(path);

    expect(body).toContain('the bar');
    expect(frame).toBeNull();
    expect(policy).toMatch(new RegExp(`frame-ancestors 'self'[^;]* ${app.url}(;| |$)`));
  });

  it.each(['/', '/settings', '/sign-in', '/barrier'])('lets nobody else frame %s', async (path) => {
    const { body, frame, policy } = await pageAt(path);

    expect(body).toContain('the core');
    expect(frame).toBe('SAMEORIGIN');
    expect(policy).not.toContain('frame-ancestors');
  });

  it('runs its own scripts, posts to itself, and frames apps only', async () => {
    const { policy } = await pageAt('/settings');

    expect(policy).toContain("script-src 'self' blob:; object-src 'none'; base-uri 'self'");
    expect(policy).toContain("form-action 'self'");
    expect(policy).toMatch(new RegExp(`frame-src 'self' blob:[^;]* ${app.url}(;| |$)`));
  });

  it('loads pictures from itself, the apps and the app repositories only', async () => {
    const { policy } = await pageAt('/artemis');
    const images = policy.split('; ').find((directive) => directive.startsWith('img-src'));

    expect(images?.startsWith("img-src 'self' data: blob:")).toBe(true);
    expect(images?.split(' ')).toContain(app.url);
    expect(images).not.toMatch(/ https:( |$)|\*/);
  });
});
