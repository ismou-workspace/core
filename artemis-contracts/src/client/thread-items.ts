import {
  type ActionTrace,
  type AnswerError,
  type ApprovalOutcome,
  type ArtemisUIMessage,
  type ArtemisUIMessagePart,
  type EntityCardData,
  isToolPart,
  type MessageEntity,
  partTiming,
  type SteerData,
  TOOL_NAMES,
  toolNameOf,
  type Wait,
} from '../index.ts';
import { type AnswerPart, answerParts } from './answer-parts.ts';
import { reactionOf } from './answer-reaction.ts';
import {
  attachedEntitiesOf,
  attachedFilesOf,
  type FilePart,
  segmentsOf,
  textOf,
  toolStatusOf,
} from './message-parts.ts';

export type ThreadSide = 'person' | 'artemis';

/** What the thread shows, top to bottom, on every client. */
export type ThreadItem = { key: string } & (
  | { kind: 'day'; date: string }
  | {
      kind: 'message';
      messageId: string;
      text: string;
      /** The emoji she reacted to it with. */
      reaction: string | null;
    }
  | { kind: 'attachments'; messageId: string; files: FilePart[]; entities: MessageEntity[] }
  | { kind: 'answer'; messageId: string; part: AnswerPart }
  /** What she read, in a row: their subjects, one line for them all. */
  | { kind: 'read'; messageId: string; subjects: string[] }
  | { kind: 'wait'; messageId: string; wait: Wait; open: boolean; outcome: ApprovalOutcome | null }
  | { kind: 'trace'; messageId: string; trace: ActionTrace }
  /** Sent while she answers: `waiting` until her step ends. */
  | { kind: 'steer'; messageId: string; data: SteerData; waiting: boolean }
  | { kind: 'stopped'; messageId: string }
  | { kind: 'failed'; messageId: string; error: AnswerError }
);

export type ThreadEntry = ThreadItem & {
  side: ThreadSide | null;
  /** It follows, or is followed by, something of the same side: drawn joined. */
  joinsPrevious: boolean;
  joinsNext: boolean;
};

const READING_TOOLS: ReadonlySet<string> = new Set([
  TOOL_NAMES.readEntity,
  TOOL_NAMES.openFile,
  TOOL_NAMES.webFetch,
]);

/** The day of a moment, in the client's time zone: `2026-12-28`. */
function dayOf(moment: string): string {
  const date = new Date(moment);
  const two = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

/** What an answer read in a stretch of its steps. */
function subjectsOf(parts: readonly ArtemisUIMessagePart[]): string[] {
  return parts.flatMap((part) => {
    if (!isToolPart(part) || !READING_TOOLS.has(toolNameOf(part))) return [];
    if (toolStatusOf(part) !== 'done') return [];
    const { subject } = partTiming(part);
    return subject ? [subject] : [];
  });
}

/** An answer's items: its text, what it read, what it waits for and did, what joined it. */
function answerItems(message: ArtemisUIMessage): ThreadItem[] {
  const messageId = message.id;
  const running = message.metadata?.status === 'running';
  const cards: EntityCardData[] = message.parts.flatMap((part) =>
    part.type === 'data-card' ? [part.data] : [],
  );
  const joined = new Set(
    message.parts.flatMap((part) => (part.type === 'data-steer' ? [part.data.id] : [])),
  );
  const items: ThreadItem[] = [];
  let run: ArtemisUIMessagePart[] = [];
  let runStart = 0;

  const flush = (last: boolean) => {
    for (const segment of segmentsOf(run)) {
      const at = runStart + segment.start;
      if (segment.kind === 'text') {
        const writing = running && last && at + 1 >= message.parts.length;
        answerParts(segment.text, cards, { running: writing }).forEach((part, index) => {
          items.push({ kind: 'answer', key: `${messageId}:${at}:${index}`, messageId, part });
        });
      } else if (segment.kind === 'activity') {
        const subjects = subjectsOf(segment.parts);
        const previous = items.at(-1);
        if (subjects.length === 0) continue;
        if (previous?.kind === 'read') previous.subjects.push(...subjects);
        else items.push({ kind: 'read', key: `${messageId}:${at}`, messageId, subjects });
      }
    }
    run = [];
  };

  message.parts.forEach((part, index) => {
    const key = `${messageId}:${index}`;
    if (part.type === 'data-wait') {
      flush(false);
      items.push({ kind: 'wait', key, messageId, ...part.data });
    } else if (part.type === 'data-trace') {
      flush(false);
      items.push({ kind: 'trace', key, messageId, trace: part.data });
    } else if (part.type === 'data-steer') {
      flush(false);
      items.push({ kind: 'steer', key, messageId, data: part.data, waiting: false });
    } else if (part.type === 'data-queued') {
      if (!joined.has(part.data.id)) {
        flush(false);
        items.push({ kind: 'steer', key, messageId, data: part.data, waiting: true });
      }
    } else if (part.type !== 'data-card') {
      if (run.length === 0) runStart = index;
      run.push(part);
    }
  });
  flush(true);

  if (message.metadata?.status === 'stopped') {
    items.push({ kind: 'stopped', key: `${messageId}:stopped`, messageId });
  } else if (message.metadata?.status === 'failed') {
    items.push({
      kind: 'failed',
      key: `${messageId}:failed`,
      messageId,
      error: message.metadata.error ?? 'unknown',
    });
  }
  return items;
}

/** A person's message's items: what they attached, then what they wrote. */
function personItems(message: ArtemisUIMessage, reaction: string | null): ThreadItem[] {
  const messageId = message.id;
  const files = attachedFilesOf(message.parts);
  const entities = attachedEntitiesOf(message.parts);
  const text = textOf(message.parts);
  return [
    ...(files.length > 0 || entities.length > 0
      ? [
          {
            kind: 'attachments' as const,
            key: `${messageId}:attachments`,
            messageId,
            files,
            entities,
          },
        ]
      : []),
    ...(text !== '' || reaction !== null
      ? [{ kind: 'message' as const, key: messageId, messageId, text, reaction }]
      : []),
  ];
}

const sideOf = (item: ThreadItem): ThreadSide | null => {
  if (item.kind === 'day') return null;
  return item.kind === 'message' || item.kind === 'attachments' || item.kind === 'steer'
    ? 'person'
    : 'artemis';
};

/** The thread of a conversation's messages: days, bubbles and their joins, traces, waits. */
export function threadItemsOf(messages: readonly ArtemisUIMessage[]): ThreadEntry[] {
  const items: ThreadItem[] = [];
  let day: string | undefined;
  messages.forEach((message, index) => {
    const createdAt = message.metadata?.createdAt;
    const date = createdAt ? dayOf(createdAt) : day;
    if (date !== undefined && date !== day) {
      day = date;
      items.push({ kind: 'day', key: `day:${date}`, date });
    }
    if (message.role !== 'user') {
      items.push(...answerItems(message));
      return;
    }
    const next = messages[index + 1];
    const reaction = next?.role === 'assistant' ? (reactionOf(next.parts) ?? null) : null;
    items.push(...personItems(message, reaction));
  });
  return items.map((item, index) => {
    const side = sideOf(item);
    const joins = (other: ThreadItem | undefined) =>
      side !== null && other !== undefined && sideOf(other) === side;
    return {
      ...item,
      side,
      joinsPrevious: joins(items[index - 1]),
      joinsNext: joins(items[index + 1]),
    };
  });
}
