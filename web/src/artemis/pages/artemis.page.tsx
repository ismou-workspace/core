import { useUndoable } from '@ismou-workspace/app-react';
import {
  useConversation,
  useConversations,
  useMainConversation,
} from '@ismou-workspace/artemis-contracts/client';
import { useEffect, useState } from 'react';
import { useMatch, useNavigate, useParams, useSearchParams } from 'react-router';
import { ARTEMIS_PATHS, MESSAGE_PARAM } from '../app.paths';
import { ThreadScreen } from '../features/thread/thread-screen';
import { useArtemisMessages } from '../translations';

/** The message the conversation was opened around: its pages are read from there on. */
function useAround(key: string) {
  const [params] = useSearchParams();
  const wanted = params.get(MESSAGE_PARAM) ?? undefined;
  const [held, setHeld] = useState({ key, around: wanted });
  if (held.key !== key || (wanted !== undefined && wanted !== held.around)) {
    setHeld({ key, around: wanted });
  }
  return held.around;
}

function MainConversation() {
  const around = useAround('main');
  const pages = useMainConversation({ around });
  return <ThreadScreen conversationId={pages.conversation?.id} main pages={pages} />;
}

function SideConversation({ conversationId }: { conversationId: string | undefined }) {
  const t = useArtemisMessages();
  const { done } = useUndoable();
  const navigate = useNavigate();
  // A conversation started here gets its id without leaving the page: nothing to read around.
  const around = useAround(conversationId ?? 'new');
  const pages = useConversation(conversationId, { around });
  const list = useConversations();
  const gone =
    conversationId !== undefined &&
    pages.isError &&
    !pages.conversation &&
    list.data !== undefined &&
    !list.data.some(({ id }) => id === conversationId);

  useEffect(() => {
    if (!gone) return;
    done({ message: t.gone });
    void navigate(ARTEMIS_PATHS.main, { replace: true });
  }, [gone, done, t, navigate]);

  return <ThreadScreen conversationId={conversationId} main={false} pages={pages} />;
}

/**
 * Artemis, at home on the main conversation and on the side ones. One component for every address,
 * so a new conversation that gets its id stays on screen.
 */
export function ArtemisPage() {
  const { conversationId } = useParams();
  const main = useMatch(ARTEMIS_PATHS.main);
  return main ? <MainConversation /> : <SideConversation conversationId={conversationId} />;
}
