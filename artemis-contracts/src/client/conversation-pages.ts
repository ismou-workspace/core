import type { Conversation } from '../index.ts';

/**
 * A page of a conversation joined to what was already read of it: what comes before the page's
 * first message is kept, and, when the page doesn't reach the end, what comes after its last.
 * A page sharing no message with what was read stands alone.
 */
export function mergePage(read: Conversation | undefined, page: Conversation): Conversation {
  if (!read) return page;
  const ids = read.messages.map(({ id }) => id);
  const start = ids.indexOf(page.messages[0]?.id ?? '');
  const end = ids.indexOf(page.messages.at(-1)?.id ?? '');
  const older = start > 0 ? read.messages.slice(0, start) : [];
  const newer = page.after !== null && end >= 0 ? read.messages.slice(end + 1) : [];
  return {
    ...page,
    messages: [...older, ...page.messages, ...newer],
    before: older.length > 0 ? read.before : page.before,
    after: newer.length > 0 ? read.after : page.after,
  };
}

/** An older page put before what was read. */
export const prependPage = (read: Conversation, page: Conversation): Conversation => ({
  ...read,
  messages: [...page.messages, ...read.messages],
  before: page.before,
});

/** A newer page put after what was read. */
export const appendPage = (read: Conversation, page: Conversation): Conversation => ({
  ...read,
  messages: [...read.messages, ...page.messages],
  after: page.after,
});
