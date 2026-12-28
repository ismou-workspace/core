import type { ActionTrace } from '@ismou-workspace/artemis-contracts';
import { TOOL_TIMEOUT_MS } from '@ismou-workspace/artemis-contracts';
import { HTTPException } from 'hono/http-exception';
import type { MessageRepository } from '../conversations/message.repository';
import type { AnswerContent } from '../conversations/message-content';
import type { AppSession, ArtemisPlatform } from '../platform';
import type { TurnRegistry } from './turn-registry';

export interface TraceServiceOptions {
  messages: Pick<MessageRepository, 'listByConversation' | 'updateAnswer'>;
  turns: Pick<TurnRegistry, 'contentOf'>;
  callTool: ArtemisPlatform['core']['callTool'];
}

const cannot = () => new HTTPException(409, { message: 'This can’t be undone any more.' });

/**
 * Taking back what an answer did: the person's press is their agreement. The answer may still be
 * being written: its own content is then changed, and saved with it.
 */
export function createTraceService({ messages, turns, callTool }: TraceServiceOptions) {
  /** The answer holding a trace, as it is now. */
  function find(conversationId: string, toolUseId: string) {
    for (const message of messages.listByConversation(conversationId)) {
      if (message.author !== 'assistant') continue;
      const live = turns.contentOf(conversationId, message.id);
      const content: AnswerContent = live ?? message.content;
      const stored = content.traces?.find(({ trace }) => trace.toolUseId === toolUseId);
      if (stored) {
        const save = () => {
          if (!live) messages.updateAnswer(message.id, { content });
        };
        return { stored, save };
      }
    }
    throw new HTTPException(404, { message: 'No such action.' });
  }

  function mark(conversationId: string, toolUseId: string, undo: ActionTrace['undo']) {
    const { stored, save } = find(conversationId, toolUseId);
    stored.trace = { ...stored.trace, undo };
    save();
    return stored.trace;
  }

  return {
    /** `conversationId` is one of the session's account. */
    async undo(
      session: AppSession,
      conversationId: string,
      toolUseId: string,
    ): Promise<ActionTrace> {
      const { stored } = find(conversationId, toolUseId);
      const { undo } = stored;
      if (stored.trace.undo !== 'available' || !undo) throw cannot();
      // Marked first: a second press finds nothing to take back.
      mark(conversationId, toolUseId, 'running');
      const outcome = await callTool(
        session,
        { ...undo.call, files: [], confirmed: true },
        AbortSignal.timeout(TOOL_TIMEOUT_MS),
      ).catch(() => ({ kind: 'unknown' as const }));
      if (outcome.kind === 'unknown') {
        mark(conversationId, toolUseId, 'available');
        throw new HTTPException(502, { message: 'No answer in time: try again.' });
      }
      return mark(conversationId, toolUseId, outcome.kind === 'done' ? 'done' : 'refused');
    },
  };
}

export type TraceService = ReturnType<typeof createTraceService>;
