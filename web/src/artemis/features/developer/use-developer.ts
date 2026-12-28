import {
  useArtemisPreferences,
  useConversationCompaction,
} from '@ismou-workspace/artemis-contracts/client';
import { useHasPermission } from '../../../shared/session/use-current-account';

/** Developer mode, an administrator's: the conversation's compaction while it is on. */
export function useDeveloper(
  conversationId: string | undefined,
  lastMessageId: string | undefined,
  running: boolean,
) {
  const administrator = useHasPermission('admin:apps:write');
  const preferences = useArtemisPreferences();
  const on = administrator && preferences.data?.developerMode === true;
  const compaction = useConversationCompaction(
    conversationId ?? '',
    lastMessageId,
    running,
    on && conversationId !== undefined,
  );
  return { on, compaction: on ? compaction.data : undefined };
}
