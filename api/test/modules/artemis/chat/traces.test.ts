import { type ActionTrace, ARTEMIS_API_PATHS } from '@ismou-workspace/artemis-contracts';
import { fillPath } from '@ismou-workspace/contracts';
import { describe, expect, it } from 'vitest';
import { GRACE } from '../../../support/artemis/artemis-test-app';
import { toolTest } from '../../../support/artemis/tool-test';
import { answerOf } from '../../../support/artemis/ui-messages';

async function moved() {
  const t = await toolTest();
  t.script({
    name: 'calendar_reschedule',
    input: { ref: t.ref(t.event), start: '2026-12-09T09:00:00Z' },
  });
  const conversationId = await t.start();
  await t.finish(conversationId);
  const traces = async () =>
    answerOf(await t.test.conversation(t.ada, conversationId)).parts.flatMap((part) =>
      part.type === 'data-trace' ? [part.data] : [],
    );
  const undo = (cookie = t.ada) =>
    t.test.call(
      'POST',
      fillPath(ARTEMIS_API_PATHS.traceUndo, { conversationId, toolUseId: 'toolu_1' }),
      cookie,
    );
  return { t, traces, undo };
}

describe('what an answer did', () => {
  it('shows in it, without what takes it back', async () => {
    const { traces } = await moved();
    const [trace] = await traces();
    expect(trace).toEqual({
      toolUseId: 'toolu_1',
      appId: 'calendar',
      text: 'Moved “Dentist”',
      effect: 'change',
      ref: expect.stringMatching(/^t[0-9a-f]{10}$/),
      url: null,
      undo: 'available',
    });
  });

  it('is taken back once, the press standing for the agreement', async () => {
    const { t, traces, undo } = await moved();
    const response = await undo();
    expect(((await response.json()) as ActionTrace).undo).toBe('done');
    expect(t.calls.at(-1)).toMatchObject({ input: { undone: true }, confirmed: true });
    expect((await undo()).status).toBe(409);
    expect(t.calls).toHaveLength(2);
    expect((await traces())[0]?.undo).toBe('done');
  });

  it('says when the app refuses to take it back', async () => {
    const { t, undo } = await moved();
    t.test.entities.state.toolOutcome = () => ({ kind: 'refused', status: 409, message: 'No.' });
    expect(((await (await undo()).json()) as ActionTrace).undo).toBe('refused');
  });

  it('is nobody else’s to take back', async () => {
    const { t, undo } = await moved();
    expect((await undo(await t.test.signedIn(GRACE))).status).toBe(404);
    expect(t.calls).toHaveLength(1);
  });
});
