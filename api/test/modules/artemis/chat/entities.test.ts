import {
  ARTEMIS_API_PATHS,
  type ArtemisUIMessage,
  type ArtemisUIMessageChunk,
  type MessageEntity,
  TOOL_NAMES,
  type TurnPage,
  type Wait,
  type WaitAnswer,
} from '@ismou-workspace/artemis-contracts';
import { type Entity, fillPath } from '@ismou-workspace/contracts';
import { describe, expect, it } from 'vitest';
import {
  ADA,
  type ArtemisTest,
  createArtemisTest,
  readChunks,
} from '../../../support/artemis/artemis-test-app';
import { EVENT_TYPE, ITEM_TYPE } from '../../../support/artemis/fake-entity-core';
import { answerOf, personOf } from '../../../support/artemis/ui-messages';

type RequestMessage = { role: string; content: { type: string; text?: string }[] };

const messagesOf = (request: Record<string, unknown> | undefined) =>
  (request?.messages ?? []) as RequestMessage[];

/** The text of the first message Melious was sent: its turn context included. */
const firstTextOf = (request: Record<string, unknown> | undefined) =>
  (messagesOf(request)[0]?.content ?? []).map(({ text }) => text ?? '').join('\n');

/** The results of Artemis's tools Melious was sent back, in `request`. */
const toolResultsOf = (request: Record<string, unknown> | undefined) =>
  messagesOf(request)
    .flatMap(({ content }) => content)
    .filter((block) => block.type === 'tool_result') as unknown as {
    tool_use_id: string;
    is_error?: boolean;
    content: string;
  }[];

const READ_EVENTS = ['calendar.event:read'] as const;

const PAGE: TurnPage = {
  pageId: 'page-load-one',
  host: { appId: 'calendar', name: 'Calendar', url: 'http://localhost:5174/' },
  context: {
    title: 'Week of 7 December',
    entities: [],
    actions: [
      {
        name: 'show_date',
        description: 'Shows a date.',
        inputSchema: { type: 'object', properties: { date: { type: 'string' } } },
      },
    ],
    commands: [],
    localSearch: false,
  },
};

/** Ada's dentist appointment, at Calendar. */
function dentist(test: ArtemisTest) {
  return test.entities.add(EVENT_TYPE, 'calendar', ADA.id, 'evt-1', {
    title: 'Dentist',
    start: '2026-12-08T09:00:00Z',
    end: '2026-12-08T10:00:00Z',
  });
}

const ref = (entity: { type: string; providerId: string; ownerId: string; id: string }) => ({
  type: entity.type,
  providerId: entity.providerId,
  ownerId: entity.ownerId,
  id: entity.id,
});

/** The ref the person's things are named by, as a search would have given it. */
const refOf = (test: ArtemisTest, entity: Entity) => test.cardRef(ADA.id, entity);

/** Melious calls one of Artemis's tools, then says it is done. */
function scriptCall(
  test: ArtemisTest,
  name: string,
  input: Record<string, unknown>,
  id = 'toolu_1',
) {
  test.melious.script.push(
    { blocks: [{ type: 'tool_use', id, name, input }], stopReason: 'tool_use' },
    { blocks: [{ type: 'text', text: 'Done.' }] },
  );
}

/** A `data-wait` chunk: what the answer waits for, and whether it still does. */
type WaitChunk = Extract<ArtemisUIMessageChunk, { type: 'data-wait' }>;

const isWait = (chunk: ArtemisUIMessageChunk): chunk is WaitChunk => chunk.type === 'data-wait';

/** Follows the turn until it waits for something not in `seen`: what it waits for. */
async function nextWait(
  test: ArtemisTest,
  cookie: string,
  conversationId: string,
  seen: readonly Wait[] = [],
): Promise<Wait> {
  const response = await test.call(
    'GET',
    fillPath(ARTEMIS_API_PATHS.turn, { conversationId }),
    cookie,
  );
  if (response.status !== 200) throw new Error('No turn is running.');
  const skipped = new Set(seen.map(({ id }) => id));
  const chunks = await readChunks(
    response,
    (chunk) => isWait(chunk) && chunk.data.open && !skipped.has(chunk.data.wait.id),
  );
  const last = chunks.at(-1);
  if (!last || !isWait(last) || !last.data.open || skipped.has(last.data.wait.id)) {
    throw new Error('The turn ended without waiting.');
  }
  return last.data.wait;
}

/** The entities attached to a person's message, as they were then. */
const entitiesOf = (message: ArtemisUIMessage): MessageEntity[] =>
  message.parts.flatMap((part) => (part.type === 'data-entity' ? [part.data] : []));

const answerPath = (conversationId: string, waitId: string) =>
  fillPath(ARTEMIS_API_PATHS.turnWait, { conversationId, waitId });

const answer = (
  test: ArtemisTest,
  cookie: string,
  conversationId: string,
  waitId: string,
  body: WaitAnswer,
) => test.call('POST', answerPath(conversationId, waitId), cookie, body);

describe('the assistant’s entities', () => {
  it('tells Melious the types reached, and finds entities through the core', async () => {
    const test = createArtemisTest();
    const ada = await test.signedIn(ADA, false, [...READ_EVENTS]);
    dentist(test);
    test.entities.state.unavailable.add('elsewhere');
    test.entities.state.providers.push({
      type: EVENT_TYPE.id,
      provider: {
        id: 'elsewhere',
        name: 'Elsewhere',
        url: 'http://localhost:4800/',
        iconUrl: 'http://localhost:4800/icon.svg',
        operations: ['list', 'read'],
        consented: true,
        external: false,
      },
    });
    scriptCall(test, TOOL_NAMES.findEntities, { type: 'calendar.event', search: 'dentist' });

    const { conversation } = await test.send(ada, {
      kind: 'message',
      parentId: null,
      text: 'When is my dentist?',
    });

    const context = firstTextOf(test.melious.requests[0]);
    expect(context).toContain('<entity_types revision="1">');
    expect(context).toContain('<type id="calendar.event" name="Event" plural="Events" providers=');
    // Drive's items are not granted: Melious isn't told of them.
    expect(context).not.toContain('drive.item');
    const [result] = toolResultsOf(test.melious.requests[1]);
    expect(result?.is_error).toBeFalsy();
    expect(result?.content).toContain('1 found.');
    expect(result?.content).toContain('Unavailable now, their things missing: Elsewhere.');
    expect(result?.content).toContain('<entity_data>');
    expect(result?.content).toContain('"title": "Dentist"');
    expect(test.entities.state.calls).toContainEqual(
      expect.objectContaining({
        method: 'GET',
        path: '/api/entities/calendar.event',
        search: '?search=dentist',
      }),
    );
    expect(answerOf(conversation).parts).toContainEqual(
      expect.objectContaining({
        type: `tool-${TOOL_NAMES.findEntities}`,
        state: 'output-available',
        output: expect.objectContaining({ error: null }),
      }),
    );
  });

  it('turns the core’s refusals into tool errors', async () => {
    const test = createArtemisTest();
    const ada = await test.signedIn(ADA, false, [...READ_EVENTS]);
    const gone = dentist(test);
    scriptCall(test, TOOL_NAMES.readEntity, { ref: refOf(test, gone) });
    test.entities.state.entities = [];
    await test.send(ada, { kind: 'message', parentId: null, text: 'Read it.' });
    expect(toolResultsOf(test.melious.requests[1])[0]).toMatchObject({
      is_error: true,
      content: expect.stringContaining('Not found: No such entity.'),
    });

    // Signed out of the core: the types last read are still told, and the tool says so.
    test.entities.state.refuse = { status: 401, message: 'Sign in again.' };
    scriptCall(test, TOOL_NAMES.findEntities, { type: 'calendar.event' });
    await test.send(ada, { kind: 'message', parentId: null, text: 'Find them.' });
    expect(firstTextOf(test.melious.requests[2])).toContain('<type id="calendar.event"');
    expect(toolResultsOf(test.melious.requests[3])[0]).toMatchObject({
      is_error: true,
      content: expect.stringContaining('signed out'),
    });

    const again = await test.signedIn(ADA, false, [...READ_EVENTS]);

    // A type no app provides any more.
    test.entities.state.refuse = undefined;
    scriptCall(test, TOOL_NAMES.describeEntityType, { type: 'contacts.contact' });
    await test.send(again, { kind: 'message', parentId: null, text: 'Describe it.' });
    expect(toolResultsOf(test.melious.requests.at(-1))[0]).toMatchObject({
      is_error: true,
      content: expect.stringContaining('No type `contacts.contact` now'),
    });
  });

  it('tells the types last read, and reads them again for the next message', async () => {
    const test = createArtemisTest();
    const ada = await test.signedIn(ADA, false, [...READ_EVENTS]);
    const ask = async (text: string) => {
      await test.send(ada, { kind: 'message', parentId: null, text });
      return firstTextOf(test.melious.requests.at(-1));
    };

    test.entities.state.refuse = { status: 503, message: 'Later.' };
    expect(await ask('One')).toContain('<entity_types status="unavailable"/>');

    test.entities.state.refuse = undefined;
    expect(await ask('Two')).toContain('<type id="calendar.event"');

    test.entities.state.types = [];
    expect(await ask('Three')).toContain('<type id="calendar.event"');
    expect(await ask('Four')).not.toContain('<type id="calendar.event"');
  });

  it('runs a page action on the page the message came from', async () => {
    const test = createArtemisTest();
    const ada = await test.signedIn(ADA, false, [...READ_EVENTS]);
    scriptCall(test, TOOL_NAMES.pageAction, { action: 'show_date', input: { date: '2026-12-24' } });

    const started = await test.start(ada, {
      kind: 'message',
      parentId: null,
      text: 'Show me Christmas Eve.',
      page: PAGE,
    });
    const wait = await nextWait(test, ada, started.conversationId);
    expect(wait).toMatchObject({
      kind: 'page-action',
      pageId: 'page-load-one',
      action: 'show_date',
      input: { date: '2026-12-24' },
    });
    // Another load of the page (or another page) can't answer it.
    const elsewhere = await answer(test, ada, started.conversationId, wait.id, {
      kind: 'page-action',
      pageId: 'page-load-two',
      result: { ok: true, output: null },
    });
    expect(elsewhere.status).toBe(400);
    const done = await answer(test, ada, started.conversationId, wait.id, {
      kind: 'page-action',
      pageId: 'page-load-one',
      result: { ok: true, output: { shown: '2026-12-24' } },
    });
    expect(done.status).toBe(200);
    await test.follow(ada, started.conversationId);

    const context = firstTextOf(test.melious.requests[0]);
    expect(context).toContain('<page app="Calendar"');
    expect(context).toContain('"name": "show_date"');
    expect(toolResultsOf(test.melious.requests[1])[0]?.content).toContain('"shown": "2026-12-24"');

    // A message from no page: no action to run.
    scriptCall(test, TOOL_NAMES.pageAction, { action: 'show_date', input: {} });
    await test.send(
      ada,
      { kind: 'message', parentId: started.messageId, text: 'Again.' },
      started.conversationId,
    );
    expect(toolResultsOf(test.melious.requests[3]).at(-1)).toMatchObject({
      is_error: true,
      content: expect.stringContaining('came from no page'),
    });

    // An action the page doesn't offer.
    scriptCall(test, TOOL_NAMES.pageAction, { action: 'print', input: {} });
    await test.send(ada, { kind: 'message', parentId: null, text: 'Print it.', page: PAGE });
    expect(toolResultsOf(test.melious.requests[5]).at(-1)).toMatchObject({
      is_error: true,
      content: expect.stringContaining('no action `print`'),
    });
  });

  it('snapshots the entities attached to a message', async () => {
    const test = createArtemisTest();
    const ada = await test.signedIn(ADA, false, [...READ_EVENTS]);
    const event = dentist(test);

    const { started, conversation } = await test.send(ada, {
      kind: 'message',
      parentId: null,
      text: 'Move this one?',
      entities: [{ ...ref(event), via: null }],
    });

    expect(entitiesOf(personOf(conversation))).toEqual([
      { ...ref(event), via: null, title: 'Dentist', providerName: 'Calendar', file: false },
    ]);
    expect(firstTextOf(test.melious.requests[0])).toContain('<attachment type="entity"');
    expect(firstTextOf(test.melious.requests[0])).toContain('"title":"Dentist"');

    // Changed since, the entity is still given as it was when the message was sent.
    event.data = { ...(event.data as object), title: 'Orthodontist' };
    await test.send(
      ada,
      { kind: 'message', parentId: started.messageId, text: 'And now?' },
      started.conversationId,
    );
    const history = JSON.stringify(messagesOf(test.melious.requests[1]));
    expect(history).toContain('Dentist');
    expect(history).not.toContain('Orthodontist');

    // Out of reach, an entity refuses the message: nothing is saved.
    const { conversationId, response: refused } = await test.post(ada, {
      kind: 'message',
      parentId: null,
      text: 'And this?',
      entities: [{ ...ref(event), id: 'gone', via: null }],
    });
    expect(refused.status).toBe(422);
    expect(await refused.json()).toMatchObject({
      error: { message: 'An attached entity can’t be reached any more: No such entity.' },
    });
    const path = fillPath(ARTEMIS_API_PATHS.conversation, { conversationId });
    expect((await test.call('GET', path, ada)).status).toBe(404);
  });

  it('gives a file entity’s content as an attachment', async () => {
    const test = createArtemisTest();
    const ada = await test.signedIn(ADA, false, ['drive.item:read']);
    const item = test.entities.add(ITEM_TYPE, 'drive', ADA.id, 'item-1', {
      name: 'notes.md',
      contentType: 'text/markdown',
      size: 12,
    });
    test.entities.state.contents.set('item-1', {
      contentType: 'text/markdown',
      bytes: new TextEncoder().encode('# Shopping\n'),
    });

    const { conversation } = await test.send(ada, {
      kind: 'message',
      parentId: null,
      text: 'Summarize it.',
      entities: [{ ...ref(item), via: null }],
    });

    const person = personOf(conversation);
    expect(entitiesOf(person)[0]).toMatchObject({ title: 'notes.md', file: true });
    // Shown as an entity, not as a file of its own.
    expect(person.parts.filter(({ type }) => type === 'file')).toEqual([]);
    expect(test.melious.requests[0]?.messages).toContainEqual(
      expect.objectContaining({
        role: 'user',
        content: expect.arrayContaining([
          {
            type: 'text',
            text: expect.stringContaining(
              `<attachment type="file" name="notes.md" mime="text/markdown" size="11 B" entity="${refOf(test, item)}">\n# Shopping\n\n</attachment>`,
            ),
          },
        ]),
      }),
    );
    expect(test.entities.state.calls).toContainEqual(
      expect.objectContaining({
        path: `/api/entities/drive.item/drive/${ADA.id}/item-1/operations/content`,
      }),
    );
  });

  it('reads supported entity files and reports unsupported file types', async () => {
    const test = createArtemisTest();
    const ada = await test.signedIn(ADA, false, ['drive.item:read']);
    const notes = test.entities.add(ITEM_TYPE, 'drive', ADA.id, 'item-1', {
      name: 'notes.md',
      contentType: 'text/markdown',
      size: 10,
    });
    test.entities.state.contents.set('item-1', {
      contentType: 'text/markdown',
      bytes: new TextEncoder().encode('# Shopping'),
    });
    const budget = test.entities.add(ITEM_TYPE, 'drive', ADA.id, 'item-2', {
      name: 'budget.xlsx',
      contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      size: 4,
    });
    test.entities.state.contents.set('item-2', {
      contentType: 'application/octet-stream',
      bytes: new Uint8Array([80, 75, 3, 4]),
    });
    test.melious.script.push(
      {
        blocks: [
          {
            type: 'tool_use',
            id: 'toolu_1',
            name: TOOL_NAMES.openFile,
            input: { ref: refOf(test, notes) },
          },
          {
            type: 'tool_use',
            id: 'toolu_2',
            name: TOOL_NAMES.openFile,
            input: { ref: refOf(test, budget), into: 'context' },
          },
        ],
        stopReason: 'tool_use',
      },
      { blocks: [{ type: 'text', text: 'Done.' }] },
    );

    await test.send(ada, { kind: 'message', parentId: null, text: 'What do these say?' });

    const turn = messagesOf(test.melious.requests[1]).at(-1)?.content ?? [];
    const [read, unsupported] = turn.filter((block) => block.type === 'tool_result') as unknown as {
      content: { type: string; text?: string; title?: string }[] | string;
      is_error?: boolean;
    }[];
    // The AI SDK gives a result of text alone as a string.
    expect(read?.content).toEqual(expect.stringContaining('“notes.md”'));
    expect(unsupported?.is_error).toBe(true);
    expect(unsupported?.content).toContain("you can't read this file type directly");
  });

  it('refuses to read a type that has no files', async () => {
    const test = createArtemisTest();
    const ada = await test.signedIn(ADA, false, [...READ_EVENTS]);
    const event = dentist(test);
    scriptCall(test, TOOL_NAMES.openFile, { ref: refOf(test, event) });

    await test.send(ada, { kind: 'message', parentId: null, text: 'Read it.' });

    const [result] = toolResultsOf(test.melious.requests[1]);
    expect(result?.is_error).toBe(true);
    expect(result?.content).toContain('has no files');
  });
});

describe('the things an answer shows', () => {
  it('are streamed as cards before the answer ends, and kept with it', async () => {
    const test = createArtemisTest();
    const ada = test.signedIn(ADA, false, [...READ_EVENTS]);
    const event = dentist(test);
    const ref = test.cardRef(ADA.id, event);
    test.melious.script.push({
      blocks: [{ type: 'text', text: `[Dentist](thing:${ref}) and [this](thing:t0000000000)` }],
    });

    const { chunks, conversation } = await test.send(ada, {
      kind: 'message',
      parentId: null,
      text: 'When is the dentist?',
    });

    const types = chunks.map(({ type }) => type);
    expect(types.indexOf('data-card')).toBeGreaterThan(-1);
    expect(types.indexOf('data-card')).toBeLessThan(types.indexOf('finish'));
    const cards = answerOf(conversation).parts.filter((part) => part.type === 'data-card');
    // A ref the account was never given shows no card.
    expect(cards).toEqual([
      expect.objectContaining({ id: ref, data: expect.objectContaining({ state: 'here' }) }),
    ]);
  });
});
