import { createSettingsHandler, type SettingsCall } from '@ismou-workspace/app-server';
import { SETTINGS_VOCABULARY, SettingsPageSchema } from '@ismou-workspace/contracts';
import { describe, expect, it } from 'vitest';
import { ADA, createArtemisTest, GRACE } from '../../../support/artemis/artemis-test-app';

function setup({ administrator = false, computer = true } = {}) {
  const test = createArtemisTest({
    services: { melious: true, ...(computer && { dormice: true }) },
  });
  const handlerFor = (account = ADA) =>
    createSettingsHandler(
      {
        account: test.accountSettings({
          accountId: account.id,
          name: account.name,
          administrator,
        }),
      },
      { strict: true },
    );
  const handler = handlerFor();
  const call = (of?: string, locale: 'en' | 'fr' = 'en'): SettingsCall => ({
    accountId: ADA.id,
    locale,
    of,
    vocabulary: SETTINGS_VOCABULARY,
  });
  const page = async (name: string, of?: string, locale?: 'en' | 'fr') =>
    SettingsPageSchema.parse(await handler.page('account', name, call(of, locale)));
  const act = (
    action: string,
    input: Record<string, string> = {},
    { item, of }: { item?: string; of?: string } = {},
    files: Record<string, File> = {},
  ) =>
    handler.act(
      'account',
      action,
      call(of),
      { input, ...(item && { in: { list: 'memory', item } }) },
      files,
      false,
    );
  const save = (name: string, values: Record<string, string | boolean>, of?: string) =>
    handler.save('account', name, call(of), { values });
  return { test, handler, handlerFor, call, page, act, save };
}

const itemsOf = (page: Awaited<ReturnType<ReturnType<typeof setup>['page']>>, id: string) =>
  page.blocks.flatMap((block) => (block.block === 'list' && block.id === id ? block.items : []));

describe('Artemis’s settings of a person', () => {
  it('are pages of the platform’s format, in English and French', async () => {
    const { page } = setup({ administrator: true });
    for (const locale of ['en', 'fr'] as const) {
      for (const name of ['main', 'skills', 'permissions']) {
        await page(name, undefined, locale);
      }
      await page('topic', 'persona.md', locale);
    }
  });

  it('draws each topic with its tile, and titles the abilities group "Abilities"', async () => {
    const { page, act } = setup();
    await act('add-topic', { title: 'My work', content: 'Teaches maths.' });
    const main = await page('main');
    const tiles = Object.fromEntries(itemsOf(main, 'memory').map(({ id, media }) => [id, media]));

    expect(tiles['persona.md']).toEqual({ icon: 'smiley' });
    expect(tiles['my-work.md']).toEqual({ icon: 'file-text' });
    expect(
      main.blocks.find((block) => block.block === 'list' && block.id === 'abilities'),
    ).toMatchObject({
      title: 'Abilities',
    });
    expect(itemsOf(main, 'abilities').map(({ media }) => media)).toEqual([
      { icon: 'puzzle-piece' },
      { icon: 'hand' },
    ]);
  });

  it('adds a topic, changes it, forgets it and brings it back', async () => {
    const { page, act, save } = setup();
    await act('add-topic', { title: 'My work', content: 'Teaches maths.' });
    const added = itemsOf(await page('main'), 'memory').find(({ id }) => id === 'my-work.md');
    expect(added).toMatchObject({ title: 'My work', description: 'Teaches maths.' });

    await save('topic', { content: '# My work\n\nTeaches physics.' }, 'my-work.md');
    expect(JSON.stringify(await page('topic', 'my-work.md'))).toContain('physics');

    const forgot = await act('forget', {}, { of: 'my-work.md' });
    expect(forgot).toMatchObject({ message: '“My work” forgotten' });
    expect(itemsOf(await page('main'), 'memory').map(({ id }) => id)).not.toContain('my-work.md');
    await expect(page('topic', 'my-work.md')).rejects.toMatchObject({ status: 404 });

    await act('restore-topic', {}, { item: 'my-work.md' });
    expect(itemsOf(await page('main'), 'memory').map(({ id }) => id)).toContain('my-work.md');
  });

  it('never forgets her personality, nor what she knows of the person, one by one', async () => {
    const { page, act } = setup();
    expect((await page('topic', 'persona.md')).actions).toBeUndefined();
    await expect(act('forget', {}, { of: 'persona.md' })).rejects.toBeDefined();
  });

  it('keeps each account to its own memory', async () => {
    const { handlerFor, call, act } = setup();
    await act('add-topic', { title: 'Secret', content: 'Ada’s.' });
    await expect(
      handlerFor(GRACE).page('account', 'topic', { ...call('secret.md'), accountId: GRACE.id }),
    ).rejects.toMatchObject({ status: 404 });
  });

  it('sets what she may do without asking', async () => {
    const { page, save } = setup();
    const values = async () =>
      (await page('permissions')).blocks.flatMap((block) =>
        block.block === 'section'
          ? (block.fields ?? []).map((field) => [field.id, 'value' in field && field.value])
          : [],
      );
    expect(await values()).toEqual([
      ['send', 'decide'],
      ['invite', 'decide'],
      ['share', 'decide'],
      ['change', 'allow'],
      ['trash', 'allow'],
    ]);
    await save('permissions', { send: 'allow', invite: 'ask', trash: 'ask' });
    expect(await values()).toContainEqual(['send', 'allow']);
    expect(await values()).toContainEqual(['invite', 'ask']);
    expect(await values()).toContainEqual(['trash', 'ask']);
  });

  it('offers to leave to Artemis only what others receive, in English and French', async () => {
    const { page } = setup();
    const optionsOf = async (locale: 'en' | 'fr') =>
      (await page('permissions', undefined, locale)).blocks.flatMap((block) =>
        block.block === 'section'
          ? (block.fields ?? []).map((field) => [
              field.id,
              field.kind === 'choice' ? field.options.map(({ label }) => label) : [],
            ])
          : [],
      );

    expect(await optionsOf('en')).toContainEqual([
      'send',
      ['Always ask', 'Let Artemis decide', 'Always allow'],
    ]);
    expect(await optionsOf('en')).toContainEqual(['change', ['Always ask', 'Always allow']]);
    expect(await optionsOf('fr')).toContainEqual([
      'share',
      ['Toujours demander', 'Laisser Artemis décider', 'Toujours autoriser'],
    ]);
  });

  it('keeps developer mode for administrators', async () => {
    const { page } = setup();
    expect(JSON.stringify(await page('main'))).not.toContain('developer-mode');
  });

  it('teaches a skill, removes it and brings it back', async () => {
    const { page, act } = setup();
    const skill = new File(
      ['---\nname: invoices\ndescription: Files invoices.\n---\nDo it.'],
      'SKILL.md',
    );
    await act('add-skill', {}, {}, { file: skill });
    const ids = async () => itemsOf(await page('skills'), 'skills').map(({ id }) => id);
    expect(await ids()).toEqual(['invoices']);
    await act('remove-skill', {}, { item: 'invoices' });
    expect(await ids()).toEqual([]);
    await act('restore-skill', {}, { item: 'invoices' });
    expect(await ids()).toEqual(['invoices']);
  });

  it('says skills need a computer', async () => {
    const { page } = setup({ computer: false });
    expect(JSON.stringify(await page('skills'))).toContain('Skills need a computer');
  });
});
