import { ARTEMIS_API_PATHS, type Capabilities } from '@ismou-workspace/artemis-contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createProviderHealth } from '../../../../src/modules/artemis/models/provider-health';
import { createArtemisTest } from '../../../support/artemis/artemis-test-app';

afterEach(() => {
  vi.useRealTimers();
});

describe('a provider that doesn’t answer', () => {
  it('is down after two failures in a row, and back at its first answer', async () => {
    vi.useFakeTimers();
    let answers = false;
    const onChange = vi.fn();
    const health = createProviderHealth({
      probe: async () => {
        if (!answers) throw new Error('Still down.');
      },
      onChange,
    });
    health.failed('mistral', 500);
    health.succeeded('mistral');
    health.failed('mistral', undefined);
    expect(health.isDown('mistral')).toBe(false);
    health.failed('mistral', 402);
    expect(health.isDown('mistral')).toBe(true);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(health.isDown('mistral')).toBe(true);
    answers = true;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(health.isDown('mistral')).toBe(false);
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it('is not one that refused a request', () => {
    const health = createProviderHealth({ probe: async () => {}, onChange: () => {} });
    health.failed('mistral', 400);
    health.failed('mistral', 429);
    expect(health.isDown('mistral')).toBe(false);
  });
});

describe('Artemis asleep', () => {
  it('says why, and starts no answer', async () => {
    const test = createArtemisTest({ services: {} });
    const ada = test.signedIn();
    const capabilities = (await (
      await test.call('GET', ARTEMIS_API_PATHS.capabilities, ada)
    ).json()) as Capabilities;
    expect(capabilities.asleep).toBe('no-key');
    const { response } = await test.post(ada, { kind: 'message', parentId: null, text: 'Hi' });
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ asleep: 'no-key' });
  });
});
