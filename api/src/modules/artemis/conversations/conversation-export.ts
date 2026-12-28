import { THING_LINK_SCHEME } from '@ismou-workspace/artemis-contracts';
import type { Locale } from '@ismou-workspace/contracts';
import type { MessageRecord } from './message.repository';

const THING_LINK = new RegExp(`\\[([^\\]]*)\\]\\(${THING_LINK_SCHEME}[^)]*\\)`, 'g');

/** Links to things become their titles: outside Ismou they lead nowhere. */
const titled = (text: string) => text.replace(THING_LINK, '$1');

/** What a message says, with what it did; blocks stay as code. */
export function wordsOf(message: MessageRecord): string {
  if (message.author === 'person') return message.content.text;
  const texts = message.content.steps.flatMap((step) =>
    step.blocks.flatMap((block) => (block.type === 'text' ? [titled(block.text)] : [])),
  );
  const traces = (message.content.traces ?? []).map(({ trace }) => `_${trace.text}_`);
  return [...texts, ...traces].join('\n\n');
}

export interface ConversationExport {
  title: string;
  /** How the person is named in it. */
  name: string;
  locale: Locale;
  path: readonly MessageRecord[];
}

/** The version shown of a conversation, as Markdown to keep. */
export function conversationMarkdown({ title, name, locale, path }: ConversationExport): string {
  const dayOf = new Intl.DateTimeFormat(locale, { dateStyle: 'long' });
  const parts = [`# ${title}`];
  let day = '';
  for (const message of path) {
    const words = wordsOf(message).trim();
    if (!words) continue;
    const written = dayOf.format(message.createdAt);
    if (written !== day) {
      day = written;
      parts.push(`## ${day}`);
    }
    parts.push(`**${message.author === 'person' ? name : 'Artemis'}:**\n\n${words}`);
  }
  return `${parts.join('\n\n')}\n`;
}
