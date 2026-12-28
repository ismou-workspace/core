import {
  appUrl,
  fetchJson,
  fetchNoContent,
  fetchResponse,
  UnexpectedResponseError,
} from '@ismou-workspace/app-client';
import { fillPath } from '@ismou-workspace/contracts';
import { parseJsonEventStream, uiMessageChunkSchema } from 'ai';
import { z } from 'zod';
import {
  ActionTraceSchema,
  ARTEMIS_API_PATHS,
  type ArtemisUIMessageChunk,
  type ConversationPageQuery,
  ConversationSchema,
  ConversationSummarySchema,
  type ConversationUpdate,
  type TurnInput,
  type WaitAnswer,
  WaitAnswerResultSchema,
} from '../index.ts';

/** What is sent while an answer is being written: the steer kind of `TurnInput`. */
export type SteerInput = Extract<TurnInput, { kind: 'steer' }>;

const NO_CONTENT = 204;

const withId = (path: string, conversationId: string) => fillPath(path, { conversationId });

export function fetchConversations(signal?: AbortSignal) {
  return fetchJson(ARTEMIS_API_PATHS.conversations, z.array(ConversationSummarySchema), {
    signal,
  });
}

/** Which messages of a conversation to read: the latest, or from one of them. */
export type ConversationPage = Pick<ConversationPageQuery, 'before' | 'after' | 'around'>;

function pageOf(path: string, page: ConversationPage) {
  const query = new URLSearchParams(
    Object.entries(page).filter((entry): entry is [string, string] => entry[1] !== undefined),
  ).toString();
  return query === '' ? path : `${path}?${query}`;
}

/** The account's main conversation, created empty when it does not exist yet. */
export function fetchMainConversation(signal?: AbortSignal, page: ConversationPage = {}) {
  return fetchJson(pageOf(ARTEMIS_API_PATHS.mainConversation, page), ConversationSchema, {
    signal,
  });
}

export function fetchConversation(
  conversationId: string,
  signal?: AbortSignal,
  page: ConversationPage = {},
) {
  return fetchJson(
    pageOf(withId(ARTEMIS_API_PATHS.conversation, conversationId), page),
    ConversationSchema,
    { signal },
  );
}

/** Where a conversation downloads as Markdown. */
export function exportUrl(conversationId: string) {
  return appUrl(withId(ARTEMIS_API_PATHS.conversationExport, conversationId));
}

/** Takes back what an answer did; 409 when it can't be, or is done. */
export function undoTrace(conversationId: string, toolUseId: string) {
  return fetchJson(
    fillPath(ARTEMIS_API_PATHS.traceUndo, { conversationId, toolUseId }),
    ActionTraceSchema,
    { method: 'POST' },
  );
}

/** Renames a conversation. */
export function updateConversation(conversationId: string, update: ConversationUpdate) {
  return fetchJson(
    withId(ARTEMIS_API_PATHS.conversation, conversationId),
    ConversationSummarySchema,
    { method: 'PATCH', body: update },
  );
}

export function deleteConversation(conversationId: string) {
  return fetchNoContent(withId(ARTEMIS_API_PATHS.conversation, conversationId), {
    method: 'DELETE',
  });
}

/** Deletes every conversation of the account, with their files. */
export function deleteAllConversations() {
  return fetchNoContent(ARTEMIS_API_PATHS.conversations, { method: 'DELETE' });
}

export function selectBranch(conversationId: string, messageId: string) {
  return fetchJson(withId(ARTEMIS_API_PATHS.branch, conversationId), ConversationSchema, {
    method: 'PUT',
    body: { messageId },
  });
}

/**
 * The chunks of an answer's stream, the AI SDK's UI message stream (server-sent events, its
 * heartbeats and its closing `[DONE]` left out): a chunk this client can't read is skipped.
 */
function chunksOf(body: ReadableStream<Uint8Array>): ReadableStream<ArtemisUIMessageChunk> {
  return parseJsonEventStream({ stream: body, schema: uiMessageChunkSchema }).pipeThrough(
    new TransformStream({
      transform(parsed, controller) {
        if (parsed.success) controller.enqueue(parsed.value as ArtemisUIMessageChunk);
      },
    }),
  );
}

/** An answer's stream; none when no answer is being written (`204`). */
async function answerStream(
  path: string,
  init: { method: 'GET' } | { method: 'POST'; body: unknown },
  signal?: AbortSignal,
): Promise<ReadableStream<ArtemisUIMessageChunk> | undefined> {
  const response = await fetchResponse(path, {
    method: init.method,
    body: init.method === 'POST' ? init.body : undefined,
    accept: 'text/event-stream',
    signal,
  });
  if (response.status === NO_CONTENT || !response.body) return undefined;
  return chunksOf(response.body);
}

/**
 * Sends a message (new, or an edited one), or asks for an answer again: the answer, streamed as
 * it is written. A first message to an id no conversation has yet (a new UUID) starts one.
 */
export async function startTurn(conversationId: string, input: TurnInput, signal?: AbortSignal) {
  const path = withId(ARTEMIS_API_PATHS.turns, conversationId);
  const stream = await answerStream(path, { method: 'POST', body: input }, signal);
  // A turn started always streams its answer.
  if (!stream) throw new UnexpectedResponseError(path);
  return stream;
}

/**
 * Writes a steer to the answer being written: it joins the answer between its steps. Answered
 * with no stream (204); 409 when no answer is being written.
 */
export function steerTurn(conversationId: string, input: SteerInput) {
  return fetchNoContent(withId(ARTEMIS_API_PATHS.turns, conversationId), {
    method: 'POST',
    body: input,
  });
}

/** The answer being written, streamed from its start: none when none is. */
export function followTurn(conversationId: string, signal?: AbortSignal) {
  return answerStream(withId(ARTEMIS_API_PATHS.turn, conversationId), { method: 'GET' }, signal);
}

export function stopTurn(conversationId: string) {
  return fetchNoContent(withId(ARTEMIS_API_PATHS.turn, conversationId), { method: 'DELETE' });
}

/** Answers what the answer being written waits for: an approval given, a page's action run. */
export function answerWait(conversationId: string, waitId: string, answer: WaitAnswer) {
  return fetchJson(
    fillPath(ARTEMIS_API_PATHS.turnWait, { conversationId, waitId }),
    WaitAnswerResultSchema,
    { method: 'POST', body: answer },
  );
}
