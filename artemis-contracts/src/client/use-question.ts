import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type { AttachedEntity, TurnPage } from '../index.ts';
import { fetchMainConversation, stopTurn } from './conversations.api.ts';
import { conversationQueryKeys, useRefreshConversation } from './use-conversations.ts';
import { useTurn, useTurnStreams } from './use-turn.ts';

export interface Question {
  text: string;
  attach?: AttachedEntity[];
  page?: TurnPage;
}

/**
 * The questions of the bar: the first is asked in the main conversation, or in a new side one
 * while she is answering there; the next ones go to the same conversation, joining the answer
 * being written when there is one.
 */
export function useQuestion() {
  const queryClient = useQueryClient();
  const streams = useTurnStreams();
  const refresh = useRefreshConversation();
  const [conversationId, setConversationId] = useState<string>();
  const turn = useTurn(conversationId, false);

  const mutation = useMutation({
    mutationFn: async ({ text, attach = [], page }: Question) => {
      let id = conversationId;
      let parentId: string | null = null;
      let fromMain = false;
      if (id !== undefined && streams.get(id) !== undefined) {
        await streams.send(id, { kind: 'steer', id: crypto.randomUUID(), text, entities: attach });
        return;
      }
      const main = await fetchMainConversation();
      if (id === undefined && (main.running || streams.get(main.id) !== undefined)) {
        id = crypto.randomUUID();
        fromMain = true;
      } else {
        id ??= main.id;
        const conversation =
          id === main.id
            ? main
            : queryClient.getQueryData<typeof main>(conversationQueryKeys.detail(id));
        parentId = conversation?.messages.at(-1)?.id ?? null;
      }
      setConversationId(id);
      await streams.send(id, {
        kind: 'message',
        parentId,
        text,
        entities: attach,
        page,
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        fromMain,
      });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: conversationQueryKeys.list() }),
  });

  return {
    ask: (question: Question) => mutation.mutateAsync(question),
    conversationId,
    turn,
    /** A question is on its way: its answer is not followed yet. */
    pending: mutation.isPending,
    failed: mutation.isError ? mutation.error : undefined,
    stop: async () => {
      if (conversationId === undefined) return;
      await stopTurn(conversationId);
      await refresh(conversationId);
    },
  };
}
