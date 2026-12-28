import { ARTEMIS_API_PATHS, type Conversation } from '@ismou-workspace/artemis-contracts';
import { fillPath } from '@ismou-workspace/contracts';
import { describe, expect, it } from 'vitest';
import { pageOf } from '../../../../src/modules/artemis/conversations/message-page';
import { createArtemisTest } from '../../../support/artemis/artemis-test-app';

/** A path of `count` turns: a person's message then its answer. */
const path = (count: number) =>
  Array.from({ length: count * 2 }, (_, index) => ({
    id: `m${index}`,
    author: index % 2 === 0 ? ('person' as const) : ('assistant' as const),
  }));

const ids = (page: ReturnType<typeof pageOf>) => page.messages.map(({ id }) => id);

describe('a page of a conversation', () => {
  it('is the latest messages, and says where those before are', () => {
    const page = pageOf(path(5), { limit: 4 });
    expect(ids(page)).toEqual(['m6', 'm7', 'm8', 'm9']);
    expect(page).toMatchObject({ before: 'm6', after: null });
  });

  it('never starts between a message and its answer, nor ends there', () => {
    expect(ids(pageOf(path(5), { limit: 3 }))).toEqual(['m6', 'm7', 'm8', 'm9']);
    expect(ids(pageOf(path(5), { limit: 3, after: 'm1' }))).toEqual(['m2', 'm3', 'm4', 'm5']);
  });

  it('goes before and after a message, and around one', () => {
    const before = pageOf(path(5), { limit: 4, before: 'm6' });
    expect(ids(before)).toEqual(['m2', 'm3', 'm4', 'm5']);
    expect(before).toMatchObject({ before: 'm2', after: 'm5' });
    expect(pageOf(path(5), { limit: 4, after: 'm5' })).toMatchObject({ after: null });
    const around = pageOf(path(60), { limit: 40, around: 'm60' });
    expect(around.messages[0]?.id).toBe('m40');
    expect(around.messages.at(-1)?.id).toBe('m81');
  });
});

describe('a conversation read and exported', () => {
  const answered = async () => {
    const test = createArtemisTest();
    const ada = test.signedIn();
    test.melious.script.push({
      blocks: [{ type: 'text', text: 'See [the vet](thing:t0000000000).' }],
    });
    const first = await test.send(ada, { kind: 'message', parentId: null, text: 'One' });
    const id = first.started.conversationId;
    await test.send(
      ada,
      { kind: 'message', parentId: first.conversation.messages.at(-1)?.id ?? null, text: 'Two' },
      id,
    );
    const read = async (query: string) =>
      (await (
        await test.call(
          'GET',
          `${fillPath(ARTEMIS_API_PATHS.conversation, { conversationId: id })}${query}`,
          ada,
        )
      ).json()) as Conversation;
    return { test, ada, id, read };
  };

  it('gives the page asked for, of the version shown', async () => {
    const { read } = await answered();
    const latest = await read('?limit=2');
    expect(latest.messages).toHaveLength(2);
    expect(latest.before).toBe(latest.messages[0]?.id);
    const before = await read(`?limit=2&before=${latest.before}`);
    expect(before.messages).toHaveLength(2);
    expect(before.before).toBeNull();
    expect((await read('')).messages).toHaveLength(4);
  });

  it('refuses two places at once', async () => {
    const { test, ada, id } = await answered();
    const path = fillPath(ARTEMIS_API_PATHS.conversation, { conversationId: id });
    expect((await test.call('GET', `${path}?before=a&after=b`, ada)).status).toBe(400);
  });

  it('downloads as Markdown, links to things as their titles', async () => {
    const { test, ada, id } = await answered();
    const path = fillPath(ARTEMIS_API_PATHS.conversationExport, { conversationId: id });
    const response = await test.call('GET', path, ada);
    expect(response.headers.get('content-type')).toContain('text/markdown');
    const text = await response.text();
    expect(text).toContain('See the vet.');
    expect(text).not.toContain('thing:');
    expect(text).toContain('**Artemis:**');
    expect(text).toMatch(/^## /m);
  });
});
