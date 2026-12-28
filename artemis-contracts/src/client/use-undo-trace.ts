import { useMutation } from '@tanstack/react-query';
import { undoTrace } from './conversations.api.ts';
import { useRefreshConversation } from './use-conversations.ts';

/** Takes back what an answer did: the conversation is read again, its trace saying how it went. */
export function useUndoTrace(conversationId: string) {
  const refresh = useRefreshConversation();
  const mutation = useMutation({
    mutationFn: (toolUseId: string) => undoTrace(conversationId, toolUseId),
    onSettled: () => refresh(conversationId),
  });
  return {
    undo: (toolUseId: string) => mutation.mutate(toolUseId),
    pending: mutation.isPending,
  };
}
