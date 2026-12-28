import { randomBytes } from 'node:crypto';
import {
  ARTEMIS_API_PATHS,
  type Capabilities,
  SERVICES,
  type Service,
} from '@ismou-workspace/artemis-contracts';
import { createSecretBox, SECRET_KEY_BYTES } from '@ismou-workspace/server-kit';
import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { serviceKeys } from '../../../../src/modules/artemis/settings/service-key.entity';
import { ADA, createArtemisTest } from '../../../support/artemis/artemis-test-app';

const BRAVE_KEY = 'brave-another-key-4321';

/** Artemis as it starts (Melious set from the environment), and an administrator's calls. */
function setup() {
  const test = createArtemisTest();
  const { settings } = test.services;
  const setKey = (service: Service, key: string, url?: string) =>
    settings.update(service, { key, url }, ADA.id);
  const setting = (service: Service) =>
    settings.settings().find((entry) => entry.service === service);
  return { test, settings, setKey, setting };
}

describe("Artemis's outside services", () => {
  it('starts with those the environment names, their keys never shown', () => {
    const { settings } = setup();

    const listed = settings.settings();
    expect(listed.map((entry) => entry.service)).toEqual([...SERVICES]);
    expect(listed[0]).toMatchObject({
      service: 'melious',
      limit: 1,
      keys: [{ keyHint: '1234' }],
    });
    expect(listed.slice(1).every((entry) => entry.keys.length === 0)).toBe(true);
    expect(JSON.stringify(listed)).not.toContain('melious-test-key-1234');
  });

  it('tells every account what Artemis can do', async () => {
    const { test, setKey } = setup();
    const capabilities = async () =>
      (await (
        await test.call('GET', ARTEMIS_API_PATHS.capabilities, test.signedIn())
      ).json()) as Capabilities;
    expect(await capabilities()).toEqual({
      asleep: null,
      webSearch: true,
      visuals: false,
      dictation: 'recorded',
      imageGeneration: false,
      sandbox: false,
    });

    setKey('brave', BRAVE_KEY);
    expect(await capabilities()).toEqual({
      asleep: null,
      webSearch: true,
      visuals: true,
      dictation: 'recorded',
      imageGeneration: false,
      sandbox: false,
    });
  });

  it('is set by an administrator, its key in place of the one it had', () => {
    const { setKey, setting } = setup();

    expect(setKey('brave', BRAVE_KEY)).toMatchObject({
      service: 'brave',
      limit: 3,
      keys: [{ keyHint: '4321' }],
    });
    setKey('melious', 'melious-another-key-5678');
    expect(setting('melious')).toMatchObject({ keys: [{ keyHint: '5678' }] });
  });

  it('keeps the keys sealed in its database; one it can no longer open is left out', () => {
    const { test, setKey, setting } = setup();
    setKey('brave', BRAVE_KEY);

    const rows = test.database.select().from(serviceKeys).all();
    expect(rows.map(({ service }) => service).sort()).toEqual(['brave', 'melious']);
    for (const { key } of rows) {
      expect(key).toMatch(/^v1\./);
      expect(key).not.toMatch(/melious-|brave-/);
    }

    const otherKey = createSecretBox(randomBytes(SECRET_KEY_BYTES)).seal(BRAVE_KEY);
    test.database
      .update(serviceKeys)
      .set({ key: otherKey })
      .where(eq(serviceKeys.service, 'brave'))
      .run();
    expect(setting('brave')).toMatchObject({ keys: [] });
  });

  it('takes three keys for Brave Search, refuses a fourth, and removes one by its id', () => {
    const { settings, setKey, setting } = setup();
    setKey('brave', BRAVE_KEY);
    setKey('brave', 'brave-third-key-3333');
    setKey('brave', 'brave-fourth-key-4444');
    expect(setting('brave')?.keys).toHaveLength(3);
    expect(() => setKey('brave', 'brave-fifth-key-5555')).toThrow(
      expect.objectContaining({ status: 409 }),
    );

    const [, removable] = setting('brave')?.keys ?? [];
    expect(settings.removeKey('brave', removable?.id ?? '')).toMatchObject({ limit: 3 });
    expect(setting('brave')?.keys).toHaveLength(2);
    expect(() => settings.removeKey('brave', 'nope')).toThrow(
      expect.objectContaining({ status: 404 }),
    );
  });

  it('is removed by an administrator: Artemis no longer answers without Melious', async () => {
    const { test, settings, setting } = setup();

    settings.clear('melious');
    expect(setting('melious')?.keys).toEqual([]);
    const turn = await test.post(test.signedIn(), {
      kind: 'message',
      parentId: null,
      text: 'Hello',
    });
    expect(turn.response.status).toBe(503);
  });

  it('lets an administrator choose who does a feature, among those with a key', () => {
    const { settings, setKey } = setup();
    const dictation = () => settings.features().find((entry) => entry.feature === 'dictation');

    expect(dictation()).toMatchObject({ providers: ['melious'], selected: 'melious' });
    expect(() => settings.select('dictation', 'openai')).toThrow(
      expect.objectContaining({ status: 400 }),
    );

    setKey('openai', 'sk-another-key-1111');
    expect(dictation()).toMatchObject({ providers: ['openai', 'melious'], selected: 'openai' });
    settings.select('dictation', 'melious');
    expect(dictation()).toMatchObject({ selected: 'melious' });
  });

  it('keeps a regional provider’s inference where an administrator says, at its price', async () => {
    const { test, settings, setKey, setting } = setup();
    const flash = async () =>
      (await test.services.models.settings()).models.find(
        (model) => model.ref === 'mistral:mistral-5-flash',
      );

    expect(() => settings.setRegion('mistral', 'eu')).toThrow(
      expect.objectContaining({ status: 404 }),
    );
    setKey('mistral', 'mistral-test-key-5678');
    expect(setting('mistral')).toMatchObject({ region: null });
    expect((await flash())?.price).toMatchObject({ input: 0.21, output: 0.6 });

    expect(settings.setRegion('mistral', 'eu')).toMatchObject({ region: 'eu' });
    expect((await flash())?.price).toMatchObject({ input: 0.231, output: 0.66 });

    // A new key keeps the region.
    setKey('mistral', 'mistral-new-key-9999');
    expect(setting('mistral')).toMatchObject({ region: 'eu' });

    expect(() => settings.setRegion('brave', 'eu')).toThrow(
      expect.objectContaining({ status: 400 }),
    );
  });

  it('offers the model’s own search only while the model chosen has one', async () => {
    const { test, settings, setKey } = setup();
    const searchers = () =>
      settings.features().find((entry) => entry.feature === 'webSearch')?.providers;
    setKey('brave', BRAVE_KEY);
    expect(searchers()).toEqual(['builtin', 'brave']);

    setKey('mistral', 'mistral-test-key-5678');
    await test.services.models.select('chat', 'mistral:mistral-5-flash');
    expect(searchers()).toEqual(['brave']);
  });
});
