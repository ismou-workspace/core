import { describe, expect, it } from 'vitest';
import { ADA } from '../../../support/artemis/artemis-test-app';
import { MAIL, toolTest } from '../../../support/artemis/tool-test';

const move = (ref: string) => ({
  name: 'calendar_reschedule',
  input: { ref, start: '2026-12-09T09:00:00Z' },
});

describe('running a type’s tool', () => {
  it('gives the app the thing and the tool’s own input', async () => {
    const t = await toolTest();
    t.script(move(t.ref(t.event)));
    await t.finish(await t.start());
    expect(t.calls).toEqual([
      expect.objectContaining({
        type: 'calendar.event',
        tool: 'reschedule',
        providerId: 'calendar',
        entity: { ownerId: ADA.id, id: 'evt-1', via: null },
        input: { start: '2026-12-09T09:00:00Z' },
      }),
    ]);
  });

  it('asks nothing and runs nothing for a wrong input or an unknown ref', async () => {
    const t = await toolTest();
    t.setEffects({ change: 'ask' });
    t.script({ name: 'calendar_reschedule', input: { ref: t.ref(t.event) } }, move('t0000000000'));
    await t.finish(await t.start());
    expect(t.calls).toEqual([]);
    const [invalid, unknown] = t.results();
    expect(invalid?.content).toContain('Invalid input');
    expect(unknown?.content).toContain('must be the ref of a `calendar.event`');
  });

  it('says why the app refused', async () => {
    const t = await toolTest();
    t.test.entities.state.toolOutcome = () => ({
      kind: 'refused',
      status: 409,
      message: 'That day is closed.',
    });
    t.script(move(t.ref(t.event)));
    await t.finish(await t.start());
    expect(t.results()[0]).toEqual({
      error: true,
      content: expect.stringContaining('That day is closed.'),
    });
  });

  it('never tries again when nobody knows whether it ran', async () => {
    const t = await toolTest();
    t.test.entities.state.toolOutcome = () => ({ kind: 'unknown' });
    t.script(move(t.ref(t.event)));
    await t.finish(await t.start());
    expect(t.calls).toHaveLength(1);
    expect(t.results()[0]?.content).toContain('It may have been done');
  });

  it('sends the conversation’s files, and shows their names first', async () => {
    const t = await toolTest();
    const uploaded = await t.test.upload(
      t.ada,
      new File(['a,b'], 'plan.csv', { type: 'text/csv' }),
    );
    const { id } = (await uploaded.json()) as { id: string };
    t.script({ name: 'mail_send', input: { ...MAIL, files: ['plan.csv'] } });
    const { conversationId } = await t.test.start(t.ada, {
      kind: 'message',
      parentId: null,
      text: 'Send the plan.',
      fileIds: [id],
    });
    const wait = await t.nextWait(conversationId);
    expect(JSON.stringify(wait)).toContain('plan.csv');
    await t.answer(conversationId, wait, { kind: 'approval', decision: 'allow' });
    await t.finish(conversationId);
    expect(t.calls[0]?.files.map(({ name }) => name)).toEqual(['plan.csv']);
    expect(t.calls[0]?.input).toEqual(MAIL);
  });
});
