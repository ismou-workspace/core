import {
  ARTEMIS_CLIENT_MESSAGES,
  activityOf,
  type ConversationPages,
  useArtemisPreferences,
  useCapabilities,
  useConversations,
} from '@ismou-workspace/artemis-contracts/client';
import { useLocale } from '@ismou-workspace/translations/react';
import { AppPage, PageState, WindowDrop } from '@ismou-workspace/ui';
import { useCallback, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { ARTEMIS_PATHS, conversationPath } from '../../app.paths';
import { useArtemisMessages } from '../../translations';
import { useComposer } from '../composer/use-composer';
import { DeleteAllDialog, DeleteDialog, RenameDialog } from '../conversations/conversation-dialogs';
import { ConversationsDialog } from '../conversations/conversations-dialog';
import { nameMenu } from '../conversations/name-menu';
import { ContextUsage } from '../developer/context-gauge';
import { RawDialog } from '../developer/raw-dialog';
import { SummariesDialog } from '../developer/summaries-dialog';
import { useDeveloper } from '../developer/use-developer';
import type { MessageActions } from './message-actions';
import { StepsDialog } from './steps-dialog';
import { ThreadHead } from './thread-head';
import { ThreadView } from './thread-view';
import { useMessageFocus } from './use-message-focus';
import { useNewAnswers } from './use-new-answers';
import { type ThreadSession, useThreadSession } from './use-thread-session';

export interface ThreadScreenProps {
  /** None for a conversation not started yet. */
  conversationId: string | undefined;
  main: boolean;
  pages: ConversationPages;
}

/** Actions whose identity holds while the page shows, over what they do now. */
function useMessageActions(
  session: ThreadSession,
  seeSteps: (messageId: string) => void,
  setEditing: MessageActions['setEditing'],
  seeRaw: MessageActions['seeRaw'],
) {
  const navigate = useNavigate();
  const latest = useRef({ session, navigate });
  latest.current = { session, navigate };
  return useMemo<MessageActions>(
    () => ({
      say: (said) => latest.current.session.say(said),
      edit: (message, text) => latest.current.session.edit(message, text),
      regenerate: (messageId) => latest.current.session.regenerate(messageId),
      showVersion: (messageId) => latest.current.session.showVersion(messageId),
      seeSteps,
      setEditing,
      seeRaw,
      navigate: (url) => {
        const target = new URL(url, window.location.href);
        if (target.origin !== window.location.origin) window.location.assign(target.href);
        else void latest.current.navigate(`${target.pathname}${target.search}${target.hash}`);
      },
    }),
    [seeSteps, setEditing, seeRaw],
  );
}

/** A conversation as its dialogs name it. */
type Target = { id: string; title: string | null };

type Open =
  | { dialog: 'conversations' | 'deleteAll' }
  | { dialog: 'rename' | 'delete'; conversation: Target }
  | { dialog: 'raw'; messageId: string }
  | { dialog: 'summaries'; spanId?: string };

/** Artemis's page on one conversation: her head, the thread, the composer. */
export function ThreadScreen({ conversationId, main, pages }: ThreadScreenProps) {
  const t = useArtemisMessages();
  const locale = useLocale();
  const navigate = useNavigate();
  const capabilities = useCapabilities();
  const preferences = useArtemisPreferences();
  const asleep = Boolean(capabilities.data?.asleep);
  const session = useThreadSession({
    conversationId,
    pages,
    onStarted: (id) => void navigate(conversationPath(id), { replace: true }),
  });
  const [stepsOfId, setStepsOfId] = useState<string>();
  const [editing, setEditing] = useState<{ messageId: string; draft: string }>();
  const edit = useCallback(
    (messageId: string, draft: string | undefined) =>
      setEditing(draft === undefined ? undefined : { messageId, draft }),
    [],
  );
  const [open, setOpen] = useState<Open>();
  const close = () => setOpen(undefined);
  const developer = useDeveloper(conversationId, session.messages.at(-1)?.id, session.running);
  const seeRaw = useCallback((messageId: string) => setOpen({ dialog: 'raw', messageId }), []);
  const actions = useMessageActions(session, setStepsOfId, edit, developer.on ? seeRaw : undefined);
  const conversations = useConversations().data ?? [];
  const fresh = (useLocation().state as { fresh?: boolean } | null)?.fresh === true;
  const compaction = developer.compaction;
  const composer = useComposer({
    draftKey: main ? 'main' : (conversationId ?? 'new'),
    session,
    navigate: actions.navigate,
  });
  const focused = useMessageFocus(pages.conversation, session.running);
  const unread = useNewAnswers(conversationId);
  const stepsMessage = session.messages.find(({ id }) => id === stepsOfId);
  const title = main ? undefined : (pages.conversation?.title ?? t.new);
  const client = ARTEMIS_CLIENT_MESSAGES[locale].activity;
  const activity = session.running
    ? preferences.data?.showProgress
      ? activityOf(session.answer, client)
      : client.thinking
    : undefined;

  const go = (path: string) => {
    close();
    void navigate(path);
  };
  const current = conversationId && {
    id: conversationId,
    title: pages.conversation?.title ?? null,
  };
  const menu = nameMenu({
    t,
    main,
    conversationId,
    go,
    onConversations: () => setOpen({ dialog: 'conversations' }),
    onRename: () => current && setOpen({ dialog: 'rename', conversation: current }),
    onDelete: () => current && setOpen({ dialog: 'delete', conversation: current }),
    onDeleteAll: () => setOpen({ dialog: 'deleteAll' }),
  });

  return (
    <WindowDrop
      where={t.drop}
      disabled={composer.asleep}
      onDrop={(files) => composer.addFiles(files.map(({ file }) => file))}
    >
      <AppPage
        tint="none"
        plain
        bar={composer.bar}
        float={
          <>
            {/* Messages fade out under the head, over the thread, under the mascot. */}
            <div
              aria-hidden
              className="absolute inset-x-0 top-0 h-36 bg-gradient-to-b from-white via-white/70 to-transparent"
            />
            <ThreadHead
              state={asleep ? 'asleep' : session.running ? 'thinks' : 'waits'}
              line={asleep ? client.offline : (activity ?? title)}
              items={menu}
              unread={unread}
              onConversations={() => setOpen({ dialog: 'conversations' })}
            />
            {compaction && (
              <div className="pointer-events-auto absolute right-4 bottom-24 z-20">
                <ContextUsage
                  compaction={compaction}
                  onSummaries={() => setOpen({ dialog: 'summaries' })}
                />
              </div>
            )}
          </>
        }
      >
        <div data-page-id="artemis" className="mx-auto w-full max-w-160">
          {pages.isError && !pages.conversation ? (
            <PageState
              state="broken"
              title={t.loadFailed}
              text={t.loadFailedText}
              action={{ label: t.retry, onAct: pages.refetch }}
              className="pt-41 phone:pt-35"
            />
          ) : (
            <ThreadView
              conversationId={conversationId}
              main={main}
              pages={pages}
              session={session}
              actions={actions}
              asleep={asleep}
              showSteps={preferences.data?.showSteps ?? false}
              focused={focused}
              editing={editing}
              spans={compaction?.spans}
              onSummary={(spanId) => setOpen({ dialog: 'summaries', spanId })}
              fresh={fresh}
            />
          )}
        </div>
        {stepsMessage && (
          <StepsDialog message={stepsMessage} onClose={() => setStepsOfId(undefined)} />
        )}
        {open?.dialog === 'conversations' && (
          <ConversationsDialog
            current={conversationId}
            onClose={close}
            onGo={go}
            onRename={(conversation) => setOpen({ dialog: 'rename', conversation })}
            onDelete={(conversation) => setOpen({ dialog: 'delete', conversation })}
          />
        )}
        {open?.dialog === 'rename' && (
          <RenameDialog conversation={open.conversation} onClose={close} />
        )}
        {open?.dialog === 'delete' && (
          <DeleteDialog
            conversation={open.conversation}
            onClose={close}
            onDeleted={(id) => {
              if (id === conversationId) void navigate(ARTEMIS_PATHS.main);
            }}
          />
        )}
        {open?.dialog === 'deleteAll' && (
          <DeleteAllDialog
            others={conversations.filter((conversation) => !conversation.isMain).length}
            onClose={close}
            onDeleted={() => void navigate(ARTEMIS_PATHS.main, { state: { fresh: true } })}
          />
        )}
        {open?.dialog === 'raw' && conversationId && (
          <RawDialog conversationId={conversationId} messageId={open.messageId} onClose={close} />
        )}
        {open?.dialog === 'summaries' && compaction && (
          <SummariesDialog spans={compaction.spans} initial={open.spanId} onClose={close} />
        )}
      </AppPage>
    </WindowDrop>
  );
}
