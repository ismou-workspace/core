import { afterEach, describe, expect, it, vi } from 'vitest';
import { ADA } from '../../../support/artemis/artemis-test-app';
import { MAIL, toolTest } from '../../../support/artemis/tool-test';

afterEach(() => {
  vi.useRealTimers();
});

describe('what Artemis tells an account that isn’t following', () => {
  it('says she replied, once, and it is read with the conversation', async () => {
    const t = await toolTest();
    t.script({ name: 'mail_send', input: MAIL });
    const conversation = await t.start('Send it.');
    const wait = await t.nextWait(conversation);
    await t.answer(conversation, wait, { kind: 'approval', decision: 'deny' });
    await vi.waitFor(() => expect(t.test.core.notices()).toHaveLength(1));
    expect(t.test.core.notices()[0]).toMatchObject({
      accountId: ADA.id,
      level: 'normal',
      path: `/conversations/${conversation}`,
      tag: conversation,
      messages: {
        en: { title: 'Artemis replied', body: 'Done.' },
        fr: { title: 'Artemis a répondu' },
      },
    });
    await t.test.conversation(t.ada, conversation);
    expect(t.test.core.seen()).toContainEqual({ accountId: ADA.id, tag: conversation });
  });

  it('says an approval waits, twenty seconds in', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const t = await toolTest();
    t.script({ name: 'mail_send', input: MAIL });
    const conversation = await t.start('Send it.');
    await t.nextWait(conversation);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(t.test.core.notices()).toEqual([
      expect.objectContaining({
        level: 'important',
        messages: expect.objectContaining({
          en: { title: 'Artemis needs your answer', body: 'Send emails: Plans' },
        }),
      }),
    ]);
  });
});
