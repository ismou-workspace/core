import type { Account } from '@ismou-workspace/contracts';
import {
  type AccountWithPermissions,
  CORE_WEB_API_PATHS,
  type CurrentAccountResponse,
} from '@ismou-workspace/core-contracts';
import { createTestBrowser, type TestBrowser } from '@ismou-workspace/test-kit';
import { createTestImage, inspectImage } from '@ismou-workspace/test-kit/images';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { register, startTestCore, TEST_PASSWORD, type TestCore } from '../../support/test-core';
import { uploadForm } from '../../support/upload-form';

let core: TestCore;
let browser: TestBrowser;

beforeEach(async () => {
  core = await startTestCore();
  browser = createTestBrowser();
});
afterEach(() => core.close());

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

const uploadAvatar = (file: Blob) =>
  browser.request(core.api(CORE_WEB_API_PATHS.currentAccountAvatarPhoto), {
    method: 'PUT',
    body: uploadForm(file),
  });

async function uploadedAvatar(file: Blob): Promise<Account> {
  const response = await uploadAvatar(file);
  expect(response.status).toBe(200);
  return ((await response.json()) as AccountWithPermissions).account;
}

async function regeneratedAvatar(): Promise<Account> {
  const response = await browser.request(
    core.api(CORE_WEB_API_PATHS.currentAccountAvatarRegeneration),
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ seed: crypto.randomUUID() }),
    },
  );
  expect(response.status).toBe(200);
  return ((await response.json()) as AccountWithPermissions).account;
}

function fileUrlOf({ avatar }: Account): string {
  if (avatar.kind !== 'file') throw new Error('The avatar is not an uploaded picture.');
  return avatar.url;
}

describe('account avatars', () => {
  it('gives every new account a generated avatar from its own random seed', async () => {
    const { account } = await register(core, browser, 'ada@example.com');
    const { account: other } = await register(core, createTestBrowser(), 'grace@example.com');

    expect(account.avatar.kind).toBe('generated');
    if (account.avatar.kind !== 'generated' || other.avatar.kind !== 'generated') return;
    expect(account.avatar.seed).toMatch(UUID_V4);
    expect(account.avatar.seed).not.toBe(account.id);
    expect(account.avatar.seed).not.toBe(other.avatar.seed);
  });

  it('uploads a picture as a public, normalised file, replacing the previous one', async () => {
    await register(core, browser, 'ada@example.com');

    const first = await uploadedAvatar(await createTestImage({ width: 800, height: 800 }));
    expect(first.avatar).toMatchObject({ kind: 'file' });
    const firstUrl = fileUrlOf(first);
    expect(firstUrl.startsWith(`${core.url}/files/`)).toBe(true);
    const served = await fetch(firstUrl);
    expect(served.status).toBe(200);
    expect(await inspectImage(served)).toMatchObject({ format: 'webp', width: 512 });

    const second = await uploadedAvatar(await createTestImage({ width: 64, height: 64 }));
    expect(fileUrlOf(second)).not.toBe(firstUrl);
    expect((await fetch(firstUrl)).status).toBe(404);

    // The session shows the new avatar too.
    const { current } = (await (
      await browser.request(core.api(CORE_WEB_API_PATHS.currentSession))
    ).json()) as CurrentAccountResponse;
    expect(current?.account.avatar).toEqual(second.avatar);
  });

  it('refuses files that are not accepted images, and signed-out browsers', async () => {
    await register(core, browser, 'ada@example.com');

    const text = new File(['hello'], 'notes.txt', { type: 'text/plain' });
    expect((await uploadAvatar(text)).status).toBe(415);
    expect(
      (
        await createTestBrowser().request(core.api(CORE_WEB_API_PATHS.currentAccountAvatarPhoto), {
          method: 'PUT',
          body: uploadForm(await createTestImage({ width: 10, height: 10 })),
        })
      ).status,
    ).toBe(401);
  });

  it('regenerates a new seed and deletes the uploaded picture', async () => {
    const { account } = await register(core, browser, 'ada@example.com');
    const initialSeed = account.avatar.kind === 'generated' ? account.avatar.seed : undefined;
    const pictureUrl = fileUrlOf(
      await uploadedAvatar(await createTestImage({ width: 10, height: 10 })),
    );

    const regenerated = await regeneratedAvatar();
    expect(regenerated.avatar.kind).toBe('generated');
    expect(regenerated.avatar.kind === 'generated' && regenerated.avatar.seed).not.toBe(
      initialSeed,
    );
    expect((await fetch(pictureUrl)).status).toBe(404);

    const again = await regeneratedAvatar();
    expect(again.avatar).not.toEqual(regenerated.avatar);
  });

  it('deletes the uploaded picture with the account', async () => {
    await register(core, browser, 'ada@example.com');
    // The first account is the last administrator: a second one lets it go.
    const second = createTestBrowser();
    await register(core, second, 'grace@example.com');
    browser = second;
    const pictureUrl = fileUrlOf(
      await uploadedAvatar(await createTestImage({ width: 10, height: 10 })),
    );

    const deletion = await second.sendJson(
      core.api(CORE_WEB_API_PATHS.currentAccount),
      { password: TEST_PASSWORD },
      'DELETE',
    );
    expect(deletion.status).toBe(204);
    expect((await fetch(pictureUrl)).status).toBe(404);
  });
});
