import { CORE_API_PATHS, type UsageSummary } from '@ismou-workspace/contracts';
import { createTestBrowser, type TestBrowser } from '@ismou-workspace/test-kit';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { register, startTestCore, type TestCore } from '../../support/test-core';

let core: TestCore;
let ada: TestBrowser;

beforeEach(async () => {
  core = await startTestCore();
  ada = createTestBrowser();
  await register(core, ada, 'ada@example.com');
});

afterEach(() => core.close());

const patch = (browser: TestBrowser, body: unknown) =>
  browser.request(core.api(CORE_API_PATHS.displayPreferences), {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

describe('display preferences', () => {
  it('accepts an empty patch, refuses any change', async () => {
    expect((await patch(ada, {})).status).toBe(200);
    expect((await patch(ada, { compactRows: true })).status).toBe(400);
    expect((await patch(createTestBrowser(), {})).status).toBe(401);
  });
});

describe('usage summary', () => {
  it('gives the disk’s use and size to an account', async () => {
    const response = await ada.request(core.api(CORE_API_PATHS.usageSummary));
    const { usedBytes, totalBytes } = (await response.json()) as UsageSummary;

    expect(usedBytes).toBeGreaterThanOrEqual(0);
    expect(totalBytes).toBeGreaterThanOrEqual(usedBytes);
    expect((await createTestBrowser().request(core.api(CORE_API_PATHS.usageSummary))).status).toBe(
      401,
    );
  });
});
