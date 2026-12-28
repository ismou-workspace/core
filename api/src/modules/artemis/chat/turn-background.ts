import type { ConversationRepository } from '../conversations/conversation.repository';
import type {
  AnswerRecord,
  MessageRecord,
  MessageRepository,
} from '../conversations/message.repository';
import { createMessageTree } from '../conversations/message-tree';

/*
 * What a message's context tells besides what stands: what the person took back, and what was
 * said in the main chat when a side one opens because it was busy.
 */

/** The most of the main conversation a side one is told. */
const MAIN_MESSAGES = 6;
const MAIN_CHARACTERS = 6_000;

/**
 * What the person took back since the message before, told once: each is marked as told on its
 * answer.
 */
export function takeUndone(
  path: readonly MessageRecord[],
  messages: Pick<MessageRepository, 'updateAnswer'>,
): string[] {
  const answers = path.filter((message): message is AnswerRecord => message.author === 'assistant');
  return answers.flatMap((answer) => {
    const untold = (answer.content.traces ?? []).filter(
      ({ trace, told }) => trace.undo === 'done' && !told,
    );
    if (untold.length === 0) return [];
    for (const stored of untold) stored.told = true;
    messages.updateAnswer(answer.id, { content: answer.content });
    return untold.map(({ trace }) => trace.text);
  });
}

/** What a message says in words. */
function wordsOf(message: MessageRecord): string {
  if (message.author === 'person') return message.content.text;
  return message.content.steps
    .flatMap((step) => step.blocks.flatMap((block) => (block.type === 'text' ? [block.text] : [])))
    .join('\n');
}

/** The last messages of the account's main conversation, the latest kept when they are long. */
export function mainConversationOf(
  accountId: string,
  conversations: Pick<ConversationRepository, 'findMain'>,
  messages: Pick<MessageRepository, 'listByConversation'>,
): string | undefined {
  const main = conversations.findMain(accountId);
  if (!main?.activeLeafId) return undefined;
  const path = createMessageTree(messages.listByConversation(main.id)).pathTo(main.activeLeafId);
  const text = path
    .flatMap((message) => {
      const words = wordsOf(message).trim();
      const who = message.author === 'person' ? 'Person' : 'Artemis';
      return words ? [`${who}: ${words}`] : [];
    })
    .slice(-MAIN_MESSAGES)
    .join('\n');
  return text.slice(-MAIN_CHARACTERS) || undefined;
}
