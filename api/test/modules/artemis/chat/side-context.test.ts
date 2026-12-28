import { ARTEMIS_API_PATHS } from '@ismou-workspace/artemis-contracts';
import { describe, expect, it } from 'vitest';
import { ADA, createArtemisTest } from '../../../support/artemis/artemis-test-app';
import { toolTest } from '../../../support/artemis/tool-test';

type Request = { system: unknown; tools: unknown; messages: { content: { text?: string }[] }[] };

const firstText = (request: unknown) =>
  (request as Request).messages[0]?.content.map(({ text }) => text ?? '').join('\n') ?? '';

describe('what a model is given', () => {
  it('has the same system prompt and tools when nothing changed', async () => {
    const t = await toolTest();
    const first = await t.test.send(t.ada, { kind: 'message', parentId: null, text: 'One' });
    await t.test.send(
      t.ada,
      {
        kind: 'message',
        parentId: first.conversation.messages.at(-1)?.id ?? null,
        text: 'Two',
      },
      first.started.conversationId,
    );
    const [a, b] = t.test.melious.requests as unknown as Request[];
    expect(JSON.stringify(a?.tools)).toContain('calendar_reschedule');
    expect(JSON.stringify(b?.system)).toBe(JSON.stringify(a?.system));
    expect(JSON.stringify(b?.tools)).toBe(JSON.stringify(a?.tools));
  });

  it('includes the end of the main chat in a side one opened while it was busy', async () => {
    const test = createArtemisTest();
    const ada = test.signedIn(ADA);
    const main = (await (
      await test.call('GET', ARTEMIS_API_PATHS.mainConversation, ada)
    ).json()) as { id: string };
    await test.send(
      ada,
      { kind: 'message', parentId: null, text: `${'x'.repeat(7_000)} the end` },
      main.id,
    );
    await test.send(ada, { kind: 'message', parentId: null, text: 'Aside.', fromMain: true });

    const context = firstText(test.melious.requests.at(-1));
    const [, told = ''] =
      /<main_conversation>\n([\s\S]*?)\n<\/main_conversation>/.exec(context) ?? [];
    expect(told).toContain('the end');
    expect(told.length).toBeLessThanOrEqual(6_000);
  });
});
