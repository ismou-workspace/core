import { useMutation } from '@tanstack/react-query';
import type { ApprovalDecision, Wait, WaitAnswerResult } from '../index.ts';
import { answerWait } from './conversations.api.ts';

/**
 * The person's answer to what an answer waits for. `decide` gives where to go after `edit` (the
 * draft), nothing when the answer could not be sent.
 */
export function useApproval(conversationId: string, wait: Wait) {
  const mutation = useMutation({
    mutationFn: (decision: ApprovalDecision) =>
      answerWait(conversationId, wait.id, { kind: 'approval', decision }),
  });
  return {
    decide: (decision: ApprovalDecision): Promise<WaitAnswerResult | undefined> =>
      mutation.mutateAsync(decision).catch(() => undefined),
    pending: mutation.isPending,
    failed: mutation.isError,
  };
}
