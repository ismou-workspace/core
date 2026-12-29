import type { ArtemisUIMessage, CompactionGroup } from '@ismou-workspace/artemis-contracts';
import {
  type ConversationPages,
  isRunning,
  reactionOf,
  threadItemsOf,
} from '@ismou-workspace/artemis-contracts/client';
import { useLocale } from '@ismou-workspace/translations/react';
import { Button, QueuedMessage, Skeleton, Thread } from '@ismou-workspace/ui';
import { Fragment } from 'react';
import { useSuggestions } from '../../answer/use-suggestions';
import { useArtemisMessages } from '../../translations';
import { ArtemisMessage } from './artemis-message';
import { dayLabel, dayOf } from './days';
import type { MessageActions } from './message-actions';
import { PersonMessage } from './person-message';
import { TypingBubble } from './typing-bubble';
import { useLoadMore } from './use-load-more';
import type { ThreadSession } from './use-thread-session';

export interface ThreadViewProps {
  conversationId: string | undefined;
  main: boolean;
  pages: ConversationPages;
  session: ThreadSession;
  actions: MessageActions;
  asleep: boolean;
  showSteps: boolean;
  focused: string | undefined;
  /** The message being edited, if one is. */
  editing: { messageId: string; draft: string } | undefined;
  /** Developer mode: the turns summarised, each marked after its last message. */
  spans?: readonly CompactionGroup[] | undefined;
  onSummary: (id: string) => void;
  /** Everything was just deleted: she says so, in the page's words. */
  fresh: boolean;
}

const BUBBLE_SKELETONS = ['w-3/5 self-end', 'w-4/5', 'w-2/5 self-end', 'w-3/5'];

function Suggestions({ actions }: { actions: MessageActions }) {
  const questions = useSuggestions(undefined, 0);
  return (
    <div className="flex flex-wrap justify-center gap-2 py-4">
      {questions.map((question) => (
        <Button key={question} onClick={() => void actions.say({ text: question }).catch(() => {})}>
          {question}
        </Button>
      ))}
    </div>
  );
}

/** Whether something was asked today. */
const askedToday = (messages: readonly ArtemisUIMessage[]) => {
  const today = dayOf(new Date());
  return messages.some(
    ({ role, metadata }) =>
      role === 'user' && metadata !== undefined && dayOf(metadata.createdAt) === today,
  );
};

/** The messages of the conversation, by day, with what waits and what was seen. */
export function ThreadView({
  conversationId,
  main,
  pages,
  session,
  actions,
  asleep,
  showSteps,
  focused,
  editing,
  spans,
  onSummary,
  fresh,
}: ThreadViewProps) {
  const t = useArtemisMessages();
  const locale = useLocale();
  const older = useLoadMore(pages, 'before');
  const newer = useLoadMore(pages, 'after');
  const { messages, running, queued } = session;
  // Nothing to read for a conversation not started.
  const loading = conversationId !== undefined && pages.isPending && messages.length === 0;
  const last = messages.at(-1);
  const persons = messages.filter(({ role }) => role === 'user').length;
  // The answer being written may be there with nothing to show yet.
  const unanswered = last?.role === 'user';
  // She is working and nothing of her answer shows yet (thinking, or the wait before the first
  // word): her bubble holds the typing dots, the place `ArtemisMessage` would leave empty.
  const typing =
    running &&
    (unanswered ||
      (last !== undefined &&
        isRunning(last) &&
        threadItemsOf([last]).every((item) => item.kind === 'day')));
  let day: string | undefined;

  return (
    <Thread
      followKey={`${conversationId}:${persons}:${queued.length}`}
      className="pt-41 phone:pt-35"
    >
      {older.has && <div ref={older.ref} className="h-px shrink-0" />}
      {older.loading && <Skeleton className="h-11 w-3/5 shrink-0" />}
      {loading &&
        BUBBLE_SKELETONS.map((width) => (
          <Skeleton key={width} className={`h-11 shrink-0 ${width}`} />
        ))}
      {messages.map((message, index) => {
        const createdAt = message.metadata?.createdAt;
        const date = createdAt ? dayOf(createdAt) : day;
        const separator = date !== undefined && date !== day ? date : undefined;
        day = date;
        const next = messages[index + 1];
        const shared = {
          message,
          busy: running,
          asleep,
          last: index === messages.length - 1,
          focused: focused === message.id,
          actions,
        };
        return (
          <Fragment key={message.id}>
            {separator && (
              <p className="py-2 text-center text-grey text-small">
                {dayLabel(separator, t, locale)}
              </p>
            )}
            {message.role === 'user' ? (
              <PersonMessage
                {...shared}
                draft={editing?.messageId === message.id ? editing.draft : undefined}
                reaction={next?.role === 'assistant' ? reactionOf(next.parts) : undefined}
              />
            ) : (
              <ArtemisMessage
                {...shared}
                conversationId={conversationId ?? ''}
                showSteps={showSteps}
              />
            )}
            {spans
              ?.filter(({ endMessageId }) => endMessageId === message.id)
              .map(({ id, firstTurn, lastTurn }) => (
                <Button key={id} className="self-center" onClick={() => onSummary(id)}>
                  {t.pill(firstTurn, lastTurn)}
                </Button>
              ))}
          </Fragment>
        );
      })}
      {queued.map((steer) => (
        <QueuedMessage key={steer.id} when={t.queued}>
          {steer.text}
        </QueuedMessage>
      ))}
      {typing && <TypingBubble label={t.typing} />}
      {unanswered && !running && <p className="self-end text-grey text-small">{t.seen}</p>}
      {newer.has && <div ref={newer.ref} className="h-px shrink-0" />}
      {!loading && main && fresh && messages.length === 0 && (
        <p className="py-8 text-center text-grey">{t.fresh}</p>
      )}
      {!loading && !main && messages.length === 0 && (
        <div className="grid gap-1 py-8 text-center">
          <p className="font-medium text-title">{t.emptyTitle}</p>
          <p className="text-grey">{t.emptyText}</p>
        </div>
      )}
      {!loading && main && !running && !askedToday(messages) && <Suggestions actions={actions} />}
    </Thread>
  );
}
