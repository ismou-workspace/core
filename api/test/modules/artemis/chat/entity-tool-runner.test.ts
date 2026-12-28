import { TOOL_NAMES, type WaitAnswer } from '@ismou-workspace/artemis-contracts';
import { describe, expect, it } from 'vitest';
import { createEntityTools } from '../../../../src/modules/artemis/chat/entity-tool-runner';
import {
  createTurnRegistry,
  type WaitReply,
} from '../../../../src/modules/artemis/chat/turn-registry';
import type { AppSession } from '../../../../src/modules/artemis/platform';

const METADATA = { parentId: 'p1', versionIds: ['m1'], createdAt: new Date(0).toISOString() };

import { createEntityGateway } from '../../../../src/modules/artemis/entities/entity.gateway';
import { createFakeEntityCore } from '../../../support/artemis/fake-entity-core';

const SESSION: AppSession = { accountId: 'session' };

/** The entity tools on a fake core, their waits answered by `answer`. */
function toolsWith(answer: () => WaitAnswer | undefined) {
  const core = createFakeEntityCore();
  const gateway = createEntityGateway({
    core: { forAccount: async (_session, path, init) => core.routes.request(path, init) },
  });
  const tools = createEntityTools({
    gateway,
    session: SESSION,
    cards: { ref: () => 't0000000000', name: () => 't0000000000', thing: () => undefined },
    page: {
      pageId: 'page-one',
      appId: 'calendar',
      url: 'http://localhost:5174/',
      actions: ['show_date'],
    },
    traced: () => {},
    learned: () => {},
    wait: async () => answer(),
  });
  const run = (name: string, input: unknown) =>
    tools[name]?.(input, new AbortController().signal, 'toolu_1');
  return { core, run };
}

describe('the entity tools', () => {
  it('take a page gone once it doesn’t answer in time', async () => {
    const { run } = toolsWith(() => undefined);
    const outcome = await run(TOOL_NAMES.pageAction, { action: 'show_date', input: {} });
    expect(outcome).toMatchObject({
      isError: true,
      content: expect.stringContaining('did not answer within 30 seconds'),
    });
  });
});

describe('a turn’s waits', () => {
  it('end unanswered after their time, and are answered once only', async () => {
    const turns = createTurnRegistry();
    let release: () => void = () => {};
    const results: (WaitReply | undefined)[] = [];
    let waitId = '';
    turns.start(
      { conversationId: 'c1', messageId: 'm1', accountId: 'ada', metadata: METADATA },
      async (handle) => {
        results.push(
          await handle.wait(
            {
              kind: 'page-action',
              toolUseId: 'toolu_1',
              pageId: 'page-one',
              action: 'show_date',
              input: {},
            },
            10,
            (wait) => {
              waitId = wait.id;
            },
          ),
        );
        await new Promise<void>((resolve) => {
          release = resolve;
        });
      },
    );
    await new Promise((resolve) => setTimeout(resolve, 30));

    expect(results).toEqual([undefined]);
    expect(turns.answer('c1', waitId, { kind: 'approval', decision: 'allow' })).toBe('closed');
    expect(turns.answer('c1', 'other', { kind: 'approval', decision: 'allow' })).toBe('unknown');
    release();
  });

  it('end once the turn stops', async () => {
    const turns = createTurnRegistry();
    let outcome: unknown;
    turns.start(
      { conversationId: 'c1', messageId: 'm1', accountId: 'ada', metadata: METADATA },
      async (handle) => {
        outcome = await handle
          .wait(
            {
              kind: 'page-action',
              toolUseId: 'toolu_1',
              pageId: 'page-one',
              action: 'show_date',
              input: {},
            },
            60_000,
          )
          .then(
            () => 'answered',
            () => 'stopped',
          );
      },
    );
    await turns.stop('c1');
    expect(outcome).toBe('stopped');
  });
});
