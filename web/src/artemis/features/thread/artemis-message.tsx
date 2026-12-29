import type { ArtemisUIMessage } from '@ismou-workspace/artemis-contracts';
import {
  isRunning,
  type ThreadEntry,
  textOf,
  threadItemsOf,
} from '@ismou-workspace/artemis-contracts/client';
import { useLocale } from '@ismou-workspace/translations/react';
import { BranchPager, Bubble, Notice, QueuedMessage } from '@ismou-workspace/ui';
import { memo } from 'react';
import { answerContextOf, Choices, choicesOf } from '../../answer/answer-body';
import { ApprovalCard } from '../../answer/approval-card';
import { TraceLine } from '../../answer/trace-line';
import { useAnswerMessages } from '../../answer/translations';
import { useArtemisMessages } from '../../translations';
import { AnswerIdea } from './answer-idea';
import type { MessageActions } from './message-actions';
import { answerMenu } from './message-menu';
import { summaryOf } from './steps';
import { useCopy } from './use-copy';
import { MESSAGE_ID_ATTRIBUTE } from './use-message-focus';
import { useSteps } from './use-steps';

export interface ArtemisMessageProps {
  message: ArtemisUIMessage;
  conversationId: string;
  busy: boolean;
  asleep: boolean;
  last: boolean;
  focused: boolean;
  showSteps: boolean;
  actions: MessageActions;
}

/** "Thought for 0.9 s, …": opens the steps. */
function StepsLine({ message, onOpen }: { message: ArtemisUIMessage; onOpen: () => void }) {
  const t = useArtemisMessages();
  const locale = useLocale();
  const steps = useSteps(message);
  if (steps.length === 0) return null;
  return (
    <button
      type="button"
      onClick={onOpen}
      className="self-start text-left text-grey text-small hover:underline"
    >
      {summaryOf(steps, t, locale)}
    </button>
  );
}

/** An answer: its ideas in bubbles, what it read, waits for and did, and how it ended. */
export const ArtemisMessage = memo(function ArtemisMessage({
  message,
  conversationId,
  busy,
  asleep,
  last,
  focused,
  showSteps,
  actions,
}: ArtemisMessageProps) {
  const t = useArtemisMessages();
  const words = useAnswerMessages();
  const copy = useCopy();
  const running = isRunning(message);
  const items = threadItemsOf([message]).filter(
    (item): item is Exclude<ThreadEntry, { kind: 'day' }> => item.kind !== 'day',
  );
  const context = answerContextOf(message, actions.navigate);
  const bubbles = items.filter((item) => item.kind === 'answer').length;
  const retry = asleep || busy ? undefined : () => actions.regenerate(message.id);
  const versions = message.metadata?.versionIds ?? [];
  const choices = last && !running && !asleep ? choicesOf(items) : [];
  const offers = `${bubbles > 1}:${retry !== undefined}:${running}`;

  const menu = (markdown: string) => () =>
    answerMenu({
      t,
      onCopy: () => copy(markdown, t.copied),
      ...(bubbles > 1 && { onCopyFull: () => copy(textOf(message.parts), t.fullCopied) }),
      onRegenerate: retry,
      onSteps: () => actions.seeSteps(message.id),
    });

  if (items.length === 0 && versions.length < 2 && !(showSteps && !running)) return null;
  // What she read and did stands over her answer: its lines come before the bubbles.
  const over = (item: (typeof items)[number]) => item.kind === 'read' || item.kind === 'trace';
  const ordered = [...items.filter(over), ...items.filter((item) => !over(item))];

  return (
    <div
      data-voice="her"
      {...{ [MESSAGE_ID_ATTRIBUTE]: message.id }}
      className={`flex flex-col gap-1.5 ${focused ? 'rounded-control bg-mist' : ''}`}
    >
      {showSteps && !running && (
        <StepsLine message={message} onOpen={() => actions.seeSteps(message.id)} />
      )}
      {ordered.map((item) => {
        switch (item.kind) {
          case 'answer':
            return (
              <AnswerIdea
                key={item.key}
                part={item.part}
                context={context}
                offers={offers}
                menu={menu('markdown' in item.part ? item.part.markdown : textOf(message.parts))}
              />
            );
          case 'read': {
            const [subject = ''] = item.subjects;
            return (
              <p key={item.key} className="text-grey text-small">
                {item.subjects.length > 1 ? t.readMany(item.subjects.length) : t.read(subject)}
              </p>
            );
          }
          case 'wait':
            return item.wait.kind === 'approval' ? (
              <ApprovalCard
                key={item.wait.id}
                conversationId={conversationId}
                wait={item.wait}
                outcome={item.outcome}
                onNavigate={actions.navigate}
              />
            ) : null;
          case 'trace':
            return (
              <TraceLine
                key={item.trace.toolUseId}
                conversationId={conversationId}
                trace={item.trace}
                fresh={running}
                onNavigate={actions.navigate}
              />
            );
          case 'steer':
            return item.waiting ? (
              <QueuedMessage key={item.key} when={t.queued}>
                {item.data.text}
              </QueuedMessage>
            ) : (
              <Bubble key={item.key} from="me">
                {item.data.text}
              </Bubble>
            );
          case 'stopped':
            return (
              <p key={item.key} className="text-grey text-small">
                {t.stopped}
              </p>
            );
          case 'failed':
            return (
              <Notice
                key={item.key}
                tone="danger"
                title={words.panel.failed}
                className="max-w-130"
                {...(retry && { action: { label: words.panel.tryAgain, onAct: retry } })}
              >
                {words.errors[item.error]}
              </Notice>
            );
          default:
            return null;
        }
      })}
      <Choices choices={choices} onChoose={(text) => void actions.say({ text }).catch(() => {})} />
      {versions.length > 1 && (
        <fieldset disabled={busy} aria-label={t.version} className="self-start">
          <BranchPager
            from="her"
            index={versions.indexOf(message.id)}
            count={versions.length}
            onSelect={(index) => {
              const id = versions[index];
              if (id) actions.showVersion(id);
            }}
          />
        </fieldset>
      )}
    </div>
  );
});
