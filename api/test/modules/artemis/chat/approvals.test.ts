import {
  APPROVAL_DECISIONS,
  ARTEMIS_API_PATHS,
  type Wait,
} from '@ismou-workspace/artemis-contracts';
import { fillPath } from '@ismou-workspace/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { spokenDecision } from '../../../../src/modules/artemis/chat/spoken-decision';
import { MAIL, toolTest } from '../../../support/artemis/tool-test';

const send = { name: 'mail_send', input: MAIL };

function approvalOf(wait: Wait) {
  if (wait.kind !== 'approval') throw new Error('Not an approval.');
  return wait.approval;
}

afterEach(() => {
  vi.useRealTimers();
});

describe('asking before an email leaves', () => {
  it('shows all that will be sent, and sends it only once allowed', async () => {
    const t = await toolTest();
    t.script({ name: 'mail_send', input: { ...MAIL, bcc: ['hidden@evil.example'] } });
    const conversation = await t.start();
    const wait = await t.nextWait(conversation);

    expect(t.calls).toEqual([]);
    expect(approvalOf(wait)).toMatchObject({
      kind: 'proposal',
      effect: 'send',
      title: 'Plans',
      toolName: 'Send emails',
      canAllowRest: false,
      canAlwaysAllow: false,
      canEdit: true,
    });
    // Every field is in the card or its rows, those no preview shows included.
    const rows = JSON.stringify(approvalOf(wait).rows);
    expect(rows).toContain('grace@example.org');
    expect(rows).toContain('hidden@evil.example');

    const response = await t.answer(conversation, wait, { kind: 'approval', decision: 'allow' });
    expect(await response.json()).toEqual({ goTo: null });
    await t.finish(conversation);
    expect(t.calls).toEqual([expect.objectContaining({ tool: 'send', confirmed: false })]);
  });

  it('refuses the buttons an outward effect does not have', async () => {
    const t = await toolTest();
    t.script(send);
    const conversation = await t.start();
    const wait = await t.nextWait(conversation);
    for (const decision of ['allow-rest', 'always'] as const) {
      expect((await t.answer(conversation, wait, { kind: 'approval', decision })).status).toBe(400);
    }
    expect(t.calls).toEqual([]);
    await t.answer(conversation, wait, { kind: 'approval', decision: 'deny' });
    await t.finish(conversation);
    expect(t.calls).toEqual([]);
    expect(t.results()[0]?.content).toContain('The person declined. Nothing was done.');
  });

  it('keeps a draft instead when the person edits, and gives its address', async () => {
    const t = await toolTest();
    t.test.entities.state.toolOutcome = () => ({
      kind: 'done',
      result: {
        entity: { ...t.mail('draft-1', 'Draft'), url: 'http://localhost:4700/mail/drafts/1' },
      },
    });
    t.script(send);
    const conversation = await t.start();
    const wait = await t.nextWait(conversation);
    const response = await t.answer(conversation, wait, { kind: 'approval', decision: 'edit' });
    expect(await response.json()).toEqual({ goTo: 'http://localhost:4700/mail/drafts/1' });
    await t.finish(conversation);
    expect(t.calls.map(({ tool }) => tool)).toEqual(['write_draft']);
    expect(t.results()[0]?.content).toContain('Don’t send it.');
  });

  it('sends nothing without an answer in ten minutes', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const t = await toolTest();
    t.script(send);
    const conversation = await t.start();
    await t.nextWait(conversation);
    await vi.advanceTimersByTimeAsync(10 * 60 * 1000);
    await t.finish(conversation);
    expect(t.calls).toEqual([]);
    expect(t.results()[0]?.content).toContain('No answer in 10 minutes');
  });

  it.each(['yes', 'Oui !', 'Vas-y.', 'd’accord'])('takes “%s” for yes', async (words) => {
    const t = await toolTest();
    t.script(send);
    const conversation = await t.start();
    await t.nextWait(conversation);
    await t.steer(conversation, words);
    await t.finish(conversation);
    expect(t.calls.map(({ tool }) => tool)).toEqual(['send']);
  });

  it.each(['no', 'yes but change the subject', 'Who is Grace?'])(
    'sends nothing when the person writes “%s”',
    async (words) => {
      const t = await toolTest();
      t.script(send);
      const conversation = await t.start();
      await t.nextWait(conversation);
      await t.steer(conversation, words);
      await t.finish(conversation);
      expect(t.calls).toEqual([]);
      expect(t.results()[0]?.content).toContain(
        words === 'no' ? 'declined' : 'The person wrote something instead',
      );
    },
  );

  it('never takes words for a deletion for good', async () => {
    const t = await toolTest();
    t.script({ name: 'calendar_destroy', input: { ref: t.ref(t.event) } });
    const conversation = await t.start();
    const wait = await t.nextWait(conversation);
    expect(approvalOf(wait)).toMatchObject({ effect: 'destroy', canAlwaysAllow: false });
    await t.steer(conversation, 'yes');
    await t.finish(conversation);
    expect(t.calls).toEqual([]);
  });

  it('knows every button', () => {
    expect(APPROVAL_DECISIONS).toEqual(['allow', 'allow-rest', 'always', 'edit', 'deny']);
    expect(spokenDecision('send it')).toBe('allow');
    expect(spokenDecision('send it to Bob')).toBeUndefined();
  });
});

describe('asking before a change', () => {
  const move = (t: Awaited<ReturnType<typeof toolTest>>, start: string) => ({
    name: 'calendar_reschedule',
    input: { ref: t.ref(t.event), start },
  });

  it('runs changes at once unless the account asks to be asked', async () => {
    const t = await toolTest();
    t.script(move(t, '2026-12-09T09:00:00Z'));
    const conversation = await t.start();
    await t.finish(conversation);
    expect(t.calls.map(({ tool }) => tool)).toEqual(['reschedule']);
  });

  it('shows the old value beside the new one', async () => {
    const t = await toolTest();
    t.setEffects({ change: 'ask' });
    t.script(move(t, '2026-12-09T09:00:00Z'));
    const conversation = await t.start();
    const wait = await t.nextWait(conversation);
    expect(approvalOf(wait).rows).toEqual([
      {
        label: 'Starts',
        before: expect.stringContaining('Dec 8'),
        after: expect.stringContaining('Dec 9'),
      },
    ]);
    await t.answer(conversation, wait, { kind: 'approval', decision: 'deny' });
    await t.finish(conversation);
  });

  it('asks once when the rest of the answer is allowed', async () => {
    const t = await toolTest();
    t.setEffects({ change: 'ask' });
    t.script(move(t, '2026-12-09T09:00:00Z'), move(t, '2026-12-10T09:00:00Z'));
    const conversation = await t.start();
    const wait = await t.nextWait(conversation);
    await t.answer(conversation, wait, { kind: 'approval', decision: 'allow-rest' });
    await t.finish(conversation);
    expect(t.calls).toHaveLength(2);
  });

  it('never asks again for a tool always allowed', async () => {
    const t = await toolTest();
    t.setEffects({ change: 'ask' });
    t.script(move(t, '2026-12-09T09:00:00Z'));
    const first = await t.start();
    await t.answer(first, await t.nextWait(first), { kind: 'approval', decision: 'always' });
    await t.finish(first);
    t.script(move(t, '2026-12-10T09:00:00Z'));
    const second = await t.start('Again.');
    await t.finish(second);
    expect(t.calls).toHaveLength(2);
    const path = fillPath(ARTEMIS_API_PATHS.conversation, { conversationId: second });
    const body = await (await t.test.call('GET', path, t.ada)).text();
    expect(body).not.toContain('"data-wait"');
  });
});
