import { CORE_API_PATHS, fillPath } from '@ismou-workspace/contracts';
import { CORE_WEB_API_PATHS } from '@ismou-workspace/core-contracts';
import { createTestBrowser, type TestBrowser } from '@ismou-workspace/test-kit';
import { createTestImage, inspectImage } from '@ismou-workspace/test-kit/images';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { register, startTestCore, type TestCore } from '../../support/test-core';
import { uploadForm } from '../../support/upload-form';

let core: TestCore;
let browser: TestBrowser;

beforeEach(async () => {
  core = await startTestCore();
  browser = createTestBrowser();
});
afterEach(() => core.close());

const avatarImage = (accountId: string, query = '') =>
  fetch(core.api(`${fillPath(CORE_API_PATHS.accountAvatarImage, { accountId })}${query}`));

describe('account avatar images', () => {
  it('serves a generated face as a PNG, to anyone', async () => {
    const { account } = await register(core, browser, 'ada@example.com');

    const response = await avatarImage(account.id);

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('image/png');
    expect(response.headers.get('cache-control')).toMatch(/^public/);
    expect(await inspectImage(response)).toMatchObject({ format: 'png', width: 256, height: 256 });
  });

  it('serves an uploaded photo as a PNG of the asked size', async () => {
    const { account } = await register(core, browser, 'ada@example.com');
    const uploaded = await browser.request(core.api(CORE_WEB_API_PATHS.currentAccountAvatarPhoto), {
      method: 'PUT',
      body: uploadForm(await createTestImage({ width: 300, height: 200 })),
    });
    expect(uploaded.status).toBe(200);

    const response = await avatarImage(account.id, '?size=64');

    expect(response.status).toBe(200);
    expect(await inspectImage(response)).toMatchObject({ format: 'png', width: 64, height: 64 });
  });

  it('refuses sizes out of bounds, and unknown accounts', async () => {
    const { account } = await register(core, browser, 'ada@example.com');

    expect((await avatarImage(account.id, '?size=4096')).status).toBe(400);
    expect((await avatarImage(crypto.randomUUID())).status).toBe(404);
  });
});
