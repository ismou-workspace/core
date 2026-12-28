import { useUndoable } from '@ismou-workspace/app-react';
import { useConversations } from '@ismou-workspace/artemis-contracts/client';
import { useEffect, useRef } from 'react';
import { useArtemisMessages } from '../../translations';

/** Says when another conversation got an answer; true while one is unread. */
export function useNewAnswers(conversationId: string | undefined): boolean {
  const t = useArtemisMessages();
  const { done } = useUndoable();
  const conversations = useConversations();
  const seen = useRef<Set<string>>(undefined);
  const unread = (conversations.data ?? []).filter(
    ({ id, unread }) => unread && id !== conversationId,
  );
  const key = unread.map(({ id }) => id).join();
  const loaded = conversations.data !== undefined;

  useEffect(() => {
    if (!loaded) return;
    // What was already unread when the page came shows its dot, and says nothing.
    for (const summary of seen.current ? unread : []) {
      if (!seen.current?.has(summary.id)) {
        done({ message: t.newAnswer(summary.title ?? t.new) });
      }
    }
    seen.current = new Set(unread.map(({ id }) => id));
  }, [key, loaded, done, t]);

  return unread.length > 0;
}
