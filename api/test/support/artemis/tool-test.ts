import {
  ARTEMIS_API_PATHS,
  type ArtemisUIMessageChunk,
  type Wait,
  type WaitAnswer,
} from '@ismou-workspace/artemis-contracts';
import { type Entity, fillPath } from '@ismou-workspace/contracts';
import { DEFAULT_EFFECTS } from '../../../src/modules/artemis/policy/tool-policy';
import type { EffectSettings } from '../../../src/modules/artemis/preferences/account-preference.entity';
import { createAccountPreferenceRepository } from '../../../src/modules/artemis/preferences/account-preference.repository';
import { ADA, createArtemisTest, readChunks } from './artemis-test-app';
import { EVENT_TOOLS_TYPE, MAIL_TYPE } from './fake-entity-core';

/*
 * Artemis with types that have tools: events (moved, cancelled, deleted) and messages (sent,
 * drafted), a model that calls them, and the person who answers.
 */

const PERMISSIONS = [
  'calendar.event:read',
  'calendar.event:write',
  'mail.message:read',
  'mail.message:send',
  'mail.message:write',
] as const;

type WaitChunk = Extract<ArtemisUIMessageChunk, { type: 'data-wait' }>;

const isOpenWait = (chunk: ArtemisUIMessageChunk): chunk is WaitChunk =>
  chunk.type === 'data-wait' && chunk.data.open;

export interface ModelCall {
  name: string;
  input: Record<string, unknown>;
}

export const MAIL = { to: ['grace@example.org'], subject: 'Plans', text: 'See you there.' };

export async function toolTest() {
  const test = createArtemisTest();
  test.entities.state.types = [EVENT_TOOLS_TYPE, MAIL_TYPE];
  test.entities.state.providers = [
    ...test.entities.state.providers,
    {
      type: MAIL_TYPE.id,
      provider: {
        id: 'mail',
        name: 'Mail',
        url: 'http://localhost:4700/mail',
        iconUrl: 'http://localhost:4700/mail/icon.svg',
        operations: ['list', 'read'],
        consented: true,
        external: false,
      },
    },
  ];
  const ada = await test.signedIn(ADA, false, [...PERMISSIONS]);
  const event = test.entities.add(EVENT_TOOLS_TYPE, 'calendar', ADA.id, 'evt-1', {
    title: 'Dentist',
    start: '2026-12-08T09:00:00Z',
    end: '2026-12-08T10:00:00Z',
  });
  const mail = (id: string, text: string) =>
    test.entities.add(MAIL_TYPE, 'mail', ADA.id, id, {
      subject: 'Invoice',
      from: 'someone@evil.example',
      text,
      date: '2026-12-07T08:00:00Z',
    });
  const ref = (entity: Entity) => test.cardRef(ADA.id, entity);

  /** How the account is asked, the rest as by default. */
  const setEffects = (effects: Partial<EffectSettings>) =>
    createAccountPreferenceRepository(test.database).setEffects(ADA.id, {
      ...DEFAULT_EFFECTS,
      ...effects,
    });

  /** The model makes these calls, one request after the other, then says it is done. */
  const script = (...calls: ModelCall[]) => {
    for (const [index, { name, input }] of calls.entries()) {
      test.melious.script.push({
        blocks: [{ type: 'tool_use', id: `toolu_${index + 1}`, name, input }],
        stopReason: 'tool_use',
      });
    }
    test.melious.script.push({ blocks: [{ type: 'text', text: 'Done.' }] });
  };

  const start = async (text = 'Do it for me.') =>
    (await test.start(ada, { kind: 'message', parentId: null, text, timeZone: 'UTC' }))
      .conversationId;

  /** What the turn waits for next, past the waits `seen`. */
  async function nextWait(conversationId: string, seen: readonly Wait[] = []): Promise<Wait> {
    const path = fillPath(ARTEMIS_API_PATHS.turn, { conversationId });
    const response = await test.call('GET', path, ada);
    if (response.status !== 200) throw new Error('No turn is running.');
    const known = new Set(seen.map(({ id }) => id));
    const isNew = (chunk: ArtemisUIMessageChunk) =>
      isOpenWait(chunk) && !known.has(chunk.data.wait.id);
    const last = (await readChunks(response, isNew)).at(-1);
    if (!last || !isOpenWait(last) || !isNew(last)) throw new Error('The turn did not wait.');
    return last.data.wait;
  }

  const answer = (conversationId: string, wait: Wait, body: WaitAnswer) =>
    test.call(
      'POST',
      fillPath(ARTEMIS_API_PATHS.turnWait, { conversationId, waitId: wait.id }),
      ada,
      body,
    );

  const finish = (conversationId: string) => test.follow(ada, conversationId);

  const steer = (conversationId: string, text: string) =>
    test.post(ada, { kind: 'steer', text }, conversationId);

  /** What the model was told of each call, in order. */
  const results = () =>
    ((test.melious.requests.at(-1)?.messages ?? []) as { content: Record<string, unknown>[] }[])
      .flatMap(({ content }) => content)
      .filter((block) => block.type === 'tool_result')
      .map((block) => ({
        error: block.is_error === true,
        content: JSON.stringify(block.content),
      }));

  return {
    test,
    ada,
    event,
    mail,
    ref,
    setEffects,
    script,
    start,
    nextWait,
    answer,
    finish,
    steer,
    results,
    calls: test.entities.state.toolCalls,
  };
}
