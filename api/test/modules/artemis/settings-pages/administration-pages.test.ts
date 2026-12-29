import { createSettingsHandler, type SettingsCall } from '@ismou-workspace/app-server';
import {
  SETTINGS_VOCABULARY,
  SettingsOverviewSchema,
  type SettingsPage,
  SettingsPageSchema,
} from '@ismou-workspace/contracts';
import { describe, expect, it } from 'vitest';
import { ADA, createArtemisTest } from '../../../support/artemis/artemis-test-app';

const KEY = 'a-provider-key-secret-7Kq2';

function setup(services: Record<string, boolean> = { melious: true }) {
  const test = createArtemisTest({ services });
  const handler = createSettingsHandler(
    { administration: test.administrationSettings(() => 'Ada Lovelace') },
    { strict: true },
  );
  const call = (locale: 'en' | 'fr' = 'en'): SettingsCall => ({
    accountId: ADA.id,
    locale,
    of: undefined,
    vocabulary: SETTINGS_VOCABULARY,
  });
  const page = async (locale?: 'en' | 'fr'): Promise<SettingsPage> =>
    SettingsPageSchema.parse(await handler.page('administration', 'main', call(locale)));
  const act = (
    action: string,
    body: { input?: Record<string, string>; item?: string; pick?: string },
  ) =>
    handler.act(
      'administration',
      action,
      call(),
      {
        input: body.input ?? {},
        ...(body.pick && { pick: body.pick }),
        ...(body.item && { in: { list: 'providers', item: body.item } }),
      },
      {},
      false,
    );
  const save = (values: Record<string, string>) =>
    handler.save('administration', 'main', call(), { values });
  const fieldsOf = async () =>
    (await page()).blocks.flatMap((block) =>
      block.block === 'section' ? (block.fields ?? []) : [],
    );
  const fieldValue = async (id: string) => {
    const field = (await fieldsOf()).find((one) => one.id === id);
    return field && 'value' in field ? field.value : undefined;
  };
  return { test, handler, call, page, act, save, fieldValue };
}

const providersOf = (page: SettingsPage) =>
  page.blocks.flatMap((block) =>
    block.block === 'list' && block.id === 'providers' ? block.items : [],
  );

describe('Artemis’s settings of an administrator', () => {
  it('are a page of the platform’s format, in English and French, asleep or not', async () => {
    const everything = { melious: true, mistral: true, brave: true, openai: true };
    for (const services of [{} as Record<string, boolean>, everything]) {
      const { handler, call, page } = setup(services);
      for (const locale of ['en', 'fr'] as const) {
        await page(locale);
        SettingsOverviewSchema.parse(await handler.overview('administration', call(locale)));
      }
    }
  });

  it('say she is offline with no key, and offer to add one', async () => {
    const { handler, call, page } = setup({});
    expect(await handler.overview('administration', call())).toMatchObject({
      attention: { label: 'Offline' },
    });
    expect((await page()).blocks[0]).toMatchObject({
      block: 'notice',
      action: { id: 'add-provider' },
    });
  });

  it('keep a key once its provider took it, and never show it again', async () => {
    const { page, act } = setup();
    await act('add-provider', { pick: 'mistral', input: { key: KEY } });
    const listed = await page();
    expect(providersOf(listed).map(({ id }) => id)).toContain('mistral');
    expect(JSON.stringify(listed)).not.toContain(KEY);
    expect(JSON.stringify(listed)).toContain('…7Kq2');
  });

  it('save nothing of a key the provider refuses', async () => {
    const { test, page, act } = setup();
    test.openai.refuses = true;
    await expect(
      act('add-provider', { pick: 'openai', input: { key: KEY } }),
    ).rejects.toMatchObject({ fields: { key: 'The provider refused this key.' } });
    expect(providersOf(await page()).map(({ id }) => id)).not.toContain('openai');
  });

  it('remove a Brave key and bring it back', async () => {
    const { page, act } = setup({ melious: true, brave: true });
    const keys = async () => {
      const brave = providersOf(await page()).find(({ id }) => id === 'brave');
      return (brave?.details ?? []).flatMap((block) =>
        block.block === 'list' ? block.items.map(({ id }) => id) : [],
      );
    };
    await act('set-key', { item: 'brave', input: { key: KEY } });
    const [first, second] = await keys();
    await act('remove-key', { item: first });
    expect(await keys()).toEqual([second]);
    await act('restore-key', { item: first });
    expect(await keys()).toEqual([second, first]);
  });

  it('mark each model with its provider, in the choice and in its menu', async () => {
    const { page } = setup();
    const fields = (await page()).blocks.flatMap((block) =>
      block.block === 'section' ? (block.fields ?? []) : [],
    );
    const chat = fields.find(({ id }) => id === 'chat');
    if (!chat || !('options' in chat)) throw new Error('no model choice');
    expect(chat.options.length).toBeGreaterThan(0);
    for (const option of chat.options) {
      const [provider] = option.value.split(':');
      expect(option.media).toEqual({ image: `/providers/${provider}.svg` });
    }
  });

  it('set the month’s limit, which puts her to sleep once reached', async () => {
    const { save, fieldValue } = setup();
    expect(await fieldValue('monthly-limit')).toBe('none');
    await save({ 'monthly-limit': '1000' });
    expect(await fieldValue('monthly-limit')).toBe('1000');
  });
});
