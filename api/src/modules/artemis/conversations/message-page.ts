import type { ConversationPageQuery } from '@ismou-workspace/artemis-contracts';

/** How many messages `around` gives on each side. */
const AROUND = 20;

export interface MessagePage<T> {
  messages: T[];
  /** The message to ask those before from; `null` at the start. */
  before: string | null;
  /** The message to ask those after from; `null` at the end. */
  after: string | null;
}

/**
 * A page of a path, never starting between a person's message and its answer: the latest
 * messages, those before or after one, or those around it.
 */
export function pageOf<T extends { id: string; author: 'person' | 'assistant' }>(
  path: readonly T[],
  { limit, before, after, around }: ConversationPageQuery,
): MessagePage<T> {
  const indexOf = (id: string) => path.findIndex((message) => message.id === id);
  let start = Math.max(0, path.length - limit);
  let end = path.length;
  if (before !== undefined && indexOf(before) >= 0) {
    end = indexOf(before);
    start = Math.max(0, end - limit);
  } else if (after !== undefined && indexOf(after) >= 0) {
    start = indexOf(after) + 1;
    end = Math.min(path.length, start + limit);
  } else if (around !== undefined && indexOf(around) >= 0) {
    const at = indexOf(around);
    start = Math.max(0, at - AROUND);
    end = Math.min(path.length, at + AROUND + 1);
  }
  if (path[start]?.author === 'assistant' && start > 0) start--;
  // A person's message ending a page takes its answer along.
  if (path[end - 1]?.author === 'person' && path[end]?.author === 'assistant') end++;
  const messages = path.slice(start, end);
  return {
    messages,
    before: start > 0 ? (messages[0]?.id ?? null) : null,
    after: end < path.length ? (messages.at(-1)?.id ?? null) : null,
  };
}
