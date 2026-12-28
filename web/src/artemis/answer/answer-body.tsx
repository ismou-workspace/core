import {
  type ArtemisUIMessage,
  ChoicesBlockSchema,
  VISUAL_LANGUAGES,
} from '@ismou-workspace/artemis-contracts';
import {
  isRunning,
  linkedFilesOf,
  sourcesOf,
  type ThreadEntry,
  threadItemsOf,
} from '@ismou-workspace/artemis-contracts/client';
import { Button } from '@ismou-workspace/ui';
import { type AnswerContext, AnswerPartView } from './answer-part';
import { ApprovalCard } from './approval-card';
import { fenceOf } from './blocks/fence';
import { TraceLine } from './trace-line';

export interface AnswerBodyProps {
  message: ArtemisUIMessage;
  conversationId: string;
  onNavigate?: ((url: string) => void) | undefined;
  /** Given under the last message only: a choice pressed is sent. */
  onChoose?: ((choice: string) => void) | undefined;
}

/** The replies the answer's last block of choices offers. */
export function choicesOf(items: readonly ThreadEntry[]): string[] {
  for (const item of items.toReversed()) {
    if (item.kind !== 'answer' || item.part.kind !== 'block' || !item.part.complete) continue;
    const fence = fenceOf(item.part.markdown);
    if (fence.language !== VISUAL_LANGUAGES.choices) continue;
    try {
      return ChoicesBlockSchema.safeParse(JSON.parse(fence.body)).data?.choices ?? [];
    } catch {
      return [];
    }
  }
  return [];
}

/** What an answer's parts are drawn from. */
export function answerContextOf(
  message: ArtemisUIMessage,
  onNavigate?: ((url: string) => void) | undefined,
): AnswerContext {
  return {
    running: isRunning(message),
    sources: sourcesOf(message.parts),
    files: linkedFilesOf(message.parts),
    cards: message.parts.flatMap((part) => (part.type === 'data-card' ? [part.data] : [])),
    onNavigate,
  };
}

/** The replies offered under an answer, one button each. */
export function Choices({
  choices,
  onChoose,
}: {
  choices: readonly string[];
  onChoose?: ((choice: string) => void) | undefined;
}) {
  if (choices.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {choices.map((choice) => (
        <Button key={choice} onClick={() => onChoose?.(choice)}>
          {choice}
        </Button>
      ))}
    </div>
  );
}

/** An answer: its texts, cards and blocks, what it asks to agree to and what it did. */
export function AnswerBody({ message, conversationId, onNavigate, onChoose }: AnswerBodyProps) {
  const context = answerContextOf(message, onNavigate);
  const { running } = context;
  const items = threadItemsOf([message]);
  const choices = onChoose && !running ? choicesOf(items) : [];
  return (
    <div className="grid min-w-0 grid-cols-1 gap-3">
      {items.map((item) => {
        if (item.kind === 'answer') {
          return <AnswerPartView key={item.key} part={item.part} context={context} />;
        }
        if (item.kind === 'wait' && item.wait.kind === 'approval') {
          return (
            <ApprovalCard
              key={item.wait.id}
              conversationId={conversationId}
              wait={item.wait}
              outcome={item.outcome}
              onNavigate={onNavigate}
            />
          );
        }
        if (item.kind === 'trace') {
          return (
            <TraceLine
              key={item.trace.toolUseId}
              conversationId={conversationId}
              trace={item.trace}
              fresh={running}
              onNavigate={onNavigate}
            />
          );
        }
        return null;
      })}
      <Choices choices={choices} onChoose={onChoose} />
    </div>
  );
}
