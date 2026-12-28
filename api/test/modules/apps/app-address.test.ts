import { CORE_WEB_API_PATHS } from '@ismou-workspace/core-contracts';
import { createTestBrowser, type TestBrowser } from '@ismou-workspace/test-kit';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SAMPLE_MANIFEST, startTestApp } from '../../support/test-app';
import { register, startTestCore, type TestCore } from '../../support/test-core';

let core: TestCore;
let admin: TestBrowser;

beforeEach(async () => {
  core = await startTestCore();
  admin = createTestBrowser();
  await register(core, admin, 'ada@example.com');
});
afterEach(() => core.close());

describe('an app enrolled by its address', () => {
  it('has an origin of its own: no path, and not the core’s', async () => {
    const app = await startTestApp(core.url, {
      manifest: { ...SAMPLE_MANIFEST, types: [], permissions: ['account:read'] },
    });
    const manifest = await app.manifest();
    const enroll = async (request: object) => {
      const response = await admin.sendJson(core.api(CORE_WEB_API_PATHS.apps), request);
      return { status: response.status, message: await response.text() };
    };

    expect((await enroll({ url: 'https://apps.example.com/notes' })).message).toContain(
      'must be an origin',
    );
    expect((await enroll({ manifest: { ...manifest, url: core.url } })).message).toContain(
      'An app needs an address of its own.',
    );
    await app.close();
  });
});
